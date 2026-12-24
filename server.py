"""Serve the Christmas tree and its local photo album."""

from datetime import datetime
import hashlib
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import io
import json
import os
from pathlib import Path
import re
import secrets
import shutil
import socket
import stat
import subprocess
import sys
import tempfile
from threading import Lock
from urllib.parse import urlsplit
import webbrowser


ROOT = Path(__file__).resolve().parent
PAGE = 'index.html'
MUSIC = 'assets/starlight-rhythm.mp3'
GESTURES = 'js/gesture-controls.js'
SCRIPTS = (GESTURES, 'js/gesture-tuning.js', 'js/gesture-worker.js', 'js/menu.js')
MAX_PHOTO = 32 * 1024 * 1024

DISK_ASSETS = {
    'assets/starburst.mp3': 'audio/mpeg',
    'vendor/mediapipe/vision_bundle.mjs': 'text/javascript',
    'vendor/mediapipe/gesture_recognizer.task': 'application/octet-stream',
}
for suffix in ('', '_nosimd'):
    name = f'vendor/mediapipe/wasm/vision_wasm{suffix}_internal'
    DISK_ASSETS[name + '.js'] = 'text/javascript'
    DISK_ASSETS[name + '.wasm'] = 'application/wasm'

TYPES = {'.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png',
         '.webp': 'image/webp', '.avif': 'image/avif', '.bmp': 'image/bmp'}



STATUS = {
    'request': '正在请求摄像头权限',
    'connected': '摄像头已连接，等待画面',
    'loading': '正在加载手势模型',
    'ready': '手势模型已就绪，正在检查画面',
    'streaming': '已收到摄像头画面，手势识别中',
    'black': '摄像头已连接，收到的画面全黑',
    'unchecked': '已收到视频帧，画面检测不可用',
    'waiting': '摄像头已连接，正在等待新画面',
    'paused': '手势取帧已暂停',
    'off': '摄像头已关闭',
    'ended': '摄像头已断开',
    'local_required': '请用本机启动器打开手势功能',
    'permission': '摄像头访问未获许可',
    'not_found': '未找到可用摄像头',
    'not_readable': '无法读取摄像头，请检查是否被占用',
    'camera_error': '摄像头启动或取帧失败',
    'model_error': '手势模型加载或推理失败',
    'model_timeout': '手势模型初始化超时',
    'open': '识别到张掌',
    'fist': '识别到握拳',
    'pinch': '识别到捏合',
    'heart': '识别到比心',
    'left': '向左挥手，向左环绕换片',
    'right': '向右挥手，向右环绕换片',
    'slow': '已收到画面，手势识别暂时偏慢',
}


def regular(path, directory=False):
    try:
        meta = path.lstat()
        if getattr(meta, 'st_file_attributes', 0) & stat.FILE_ATTRIBUTE_REPARSE_POINT:
            return False
        return (stat.S_ISDIR if directory else stat.S_ISREG)(meta.st_mode)
    except OSError:
        return False


def pictures(folder):
    if not regular(folder, directory=True):
        return []
    def order(file):
        return [int(s) if s.isdecimal() else s for s in re.split(r'(\d+)', file.name.casefold())]
    try:
        return sorted((f for f in folder.iterdir() if f.suffix.lower() in TYPES
                       and not f.name.startswith('.') and regular(f)), key=order)
    except OSError:
        return []


def image_suffix(data):
    """The client supplies bytes only. Never accept a path or a file extension."""
    if data.startswith(b'\xff\xd8\xff'):
        return '.jpg'
    if data.startswith(b'\x89PNG\r\n\x1a\n'):
        return '.png'
    if data[:4] == b'RIFF' and data[8:12] == b'WEBP':
        return '.webp'
    if data[4:12] in (b'ftypavif', b'ftypavis'):
        return '.avif'
    if data.startswith(b'BM') and int.from_bytes(data[2:6], 'little') == len(data):
        return '.bmp'
    return None


class LocalServer(ThreadingHTTPServer):
    allow_reuse_address = False

    def server_bind(self):
        if hasattr(socket, 'SO_EXCLUSIVEADDRUSE'):
            self.socket.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        super().server_bind()


class SceneHandler(BaseHTTPRequestHandler):

    def log_message(self, *args):
        pass  # Never log the session URL or file names.

    def do_GET(self):
        try:
            self.serve()
        except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
            pass

    def session_key(self):
        server = self.server
        path = urlsplit(self.path).path
        if (self.headers.get('Host') != server.host or not path.startswith(server.prefix)
                or self.headers.get('Sec-Fetch-Site') in ('cross-site', 'same-site')):
            return None
        return path[len(server.prefix):]

    def serve(self):
        srv = self.server
        key = self.session_key()
        if key is None:
            self.send_error(404)
            return
        if key == 'photos.json':
            with srv.photo_lock:
                srv.by_size = None
                # Only session-local opaque IDs go into the browser, never names or paths.
                entries = {}
                for file in pictures(srv.album):
                    try:
                        meta = file.lstat()
                        uid = (file.name, meta.st_size, meta.st_mtime_ns)
                        handle = srv.ids.setdefault(uid, 'image/' + secrets.token_hex(12))
                        entries[handle] = file
                    except OSError:
                        continue
                srv.images = entries
            self.reply(io.BytesIO(json.dumps(list(entries)).encode()), 'application/json')
            return
        if key == MUSIC:
            self.serve_music()
            return
        asset = srv.page_assets.get(key or PAGE)
        if asset is not None:
            data, mime = asset
            self.reply(io.BytesIO(data), mime)
            return
        file = srv.images.get(key)
        if file and regular(srv.album, directory=True):
            mime = TYPES[file.suffix.lower()]
        elif key in DISK_ASSETS:
            file, mime = ROOT / key, DISK_ASSETS[key]
        else:
            self.send_error(404)
            return
        if not regular(file):
            self.send_error(404)
            return
        try:
            stream = file.open('rb')
        except OSError:
            self.send_error(404)
            return
        self.reply(stream, mime)

    def reply(self, stream, mime):
        with stream:
            length = stream.seek(0, 2)
            stream.seek(0)
            self.send_response(200)
            self.send_header('Content-Type', mime)
            self.send_header('Content-Length', str(length))
            self.send_header('Cache-Control', 'no-store')
            self.send_header('Cross-Origin-Resource-Policy', 'same-origin')
            self.send_header('X-Content-Type-Options', 'nosniff')
            self.send_header('X-Frame-Options', 'DENY')
            self.send_header('Referrer-Policy', 'no-referrer')
            self.send_header('Permissions-Policy', 'camera=(self), microphone=(), geolocation=()')
            self.send_header('Content-Security-Policy',
                "default-src 'self'; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'; "
                "style-src 'unsafe-inline'; img-src 'self' blob: data:; media-src 'self' blob:; "
                "connect-src 'self'; worker-src 'self'; frame-ancestors 'none'; base-uri 'none'")
            self.end_headers()
            shutil.copyfileobj(stream, self.wfile, 128 * 1024)

    def serve_music(self):
        # Chrome can seek back to the start on loop without retrieving the page.
        path = ROOT / MUSIC
        if not regular(path):
            self.send_error(404)
            return
        size = path.stat().st_size
        start, end = 0, size - 1
        request = self.headers.get('Range')
        if request:
            match = re.fullmatch(r'bytes=([0-9]{1,10})-([0-9]{0,10})', request)
            if match:
                start = int(match[1])
                end = min(end, int(match[2] or end))
            if not match or start > end:
                self.send_response(416)
                self.send_header('Content-Range', f'bytes */{size}')
                self.end_headers()
                return
        self.send_response(206 if request else 200)
        if request:
            self.send_header('Content-Range', f'bytes {start}-{end}/{size}')
        self.send_header('Content-Type', 'audio/mpeg')
        self.send_header('Accept-Ranges', 'bytes')
        self.send_header('Content-Length', str(end - start + 1))
        self.send_header('Cache-Control', 'private, max-age=3600')
        self.send_header('Cross-Origin-Resource-Policy', 'same-origin')
        self.end_headers()
        with path.open('rb') as source:
            source.seek(start)
            self.wfile.write(source.read(end - start + 1))

    def save_photo(self):
        srv = self.server
        raw = self.headers.get('Content-Length', '')
        if (self.headers.get('Content-Type') != 'application/octet-stream'
                or self.headers.get('X-Album-Action') != 'save-local'
                or not re.fullmatch(r'[0-9]{1,9}', raw) or not 0 < int(raw) <= MAX_PHOTO):
            self.send_error(400)
            return
        data = self.rfile.read(int(raw))
        suffix = image_suffix(data)
        if not suffix or len(data) != int(raw):
            self.send_error(415)
            return
        folder = srv.album
        digest = hashlib.sha256(data).hexdigest()
        target = folder / ('winter-' + digest + suffix)
        try:
            with srv.photo_lock:
                folder.mkdir(exist_ok=True)
                if not regular(folder, directory=True):
                    raise OSError
                # Also recognize existing originals placed manually into img.
                # Only compare bytes for files with the same length.
                if not regular(target):
                    if srv.by_size is None:
                        sizes = {}
                        for candidate in pictures(folder):
                            sizes.setdefault(candidate.stat().st_size, []).append(candidate)
                        srv.by_size = sizes
                    for candidate in srv.by_size.get(len(data), ()):
                        if candidate == target or not regular(candidate):
                            continue
                        with candidate.open('rb') as src:
                            if hashlib.file_digest(src, 'sha256').hexdigest() == digest:
                                target = candidate
                                break
                duplicate = regular(target)
                if duplicate:
                    if target.stat().st_size != len(data) or target.read_bytes() != data:
                        raise OSError
                else:
                    # Publish an entire copy at once. Neither a scan nor a second
                    # import can observe a partial file or overwrite an original.
                    tmp = tempfile.NamedTemporaryFile(dir=folder, suffix='.part', delete=False)
                    try:
                        with tmp:
                            tmp.write(data)
                        if os.name == 'nt':
                            os.rename(tmp.name, target)  # Windows never replaces an existing target.
                        else:
                            os.link(tmp.name, target)
                    finally:
                        if os.path.exists(tmp.name):
                            os.unlink(tmp.name)
                meta = target.lstat()
                uid = (target.name, meta.st_size, meta.st_mtime_ns)
                handle = srv.ids.setdefault(uid, 'image/' + secrets.token_hex(12))
                srv.images[handle] = target
        except OSError:
            self.send_error(409)
            return
        self.reply(io.BytesIO(json.dumps({'id': handle, 'duplicate': duplicate}).encode()), 'application/json')

    def do_POST(self):
        key = self.session_key()
        if (key not in ('gesture-log', 'save-photo')
                or self.headers.get('Origin') != 'http://' + self.server.host):
            self.send_error(404)
            return
        if key == 'save-photo':
            self.save_photo()
            return
        length = self.headers.get('Content-Length', '')
        if not length.isascii() or not length.isdecimal() or len(length) > 2 or not 0 < int(length) <= 32:
            self.send_error(400)
            return
        code = self.rfile.read(int(length)).decode('ascii', errors='replace')
        message = STATUS.get(code)
        if message is None:
            self.send_error(400)
            return
        print(f'[{datetime.now():%H:%M:%S}] 手势  {message}', flush=True)
        self.send_response(204)
        self.end_headers()


def make_server(port):
    assets = {PAGE: ((ROOT / PAGE).read_bytes(), 'text/html; charset=utf-8')}
    messages = ('const gestureMessages = ' + json.dumps(STATUS) + ';\n').encode('ascii')
    for name in SCRIPTS:
        script = (ROOT / name).read_bytes()
        if name == GESTURES:
            script = messages + script
        assets[name] = (script, 'text/javascript; charset=utf-8')

    server = LocalServer(('127.0.0.1', port), SceneHandler)
    server.host = f'127.0.0.1:{server.server_port}'
    server.prefix = '/' + secrets.token_urlsafe(20) + '/'
    server.url = 'http://' + server.host + server.prefix
    server.album = ROOT / 'img'
    server.images = {}
    server.ids = {}
    server.photo_lock = Lock()
    server.by_size = None
    server.page_assets = assets
    return server


def open_browser(url):
    for key in ('ProgramFiles', 'ProgramFiles(x86)', 'LOCALAPPDATA'):
        chrome = Path(os.environ.get(key, '')) / 'Google/Chrome/Application/chrome.exe'
        if not chrome.is_absolute() or not chrome.is_file():
            continue
        try:
            subprocess.Popen([str(chrome), '--new-window', url])
        except OSError:
            continue
        return True
    return webbrowser.open_new_tab(url)


def main():
    try:
        server = make_server(17837)
    except OSError:
        server = make_server(0)
    with server:
        address = server.url + ('?tune=1' if '--tune' in sys.argv else '')
        print('A Christmas Made of Stars | 星河圣诞树', flush=True)
        print(address, flush=True)
        print('左上角添加照片、开关手势与音乐。G 手势，D 调参，H 纯净展示。按 R 重新入场。', flush=True)
        print('请保留这个窗口。Ctrl+C 可停止本机服务。', flush=True)
        if '--no-browser' not in sys.argv and not open_browser(address):
            print('请将上方完整地址粘贴到 Chrome。', flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == '__main__':
    main()
