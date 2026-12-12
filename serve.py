"""Start the local whiteboard and open it in the default browser."""

from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Timer
from urllib.request import urlopen
import argparse
import socket
import sys
import webbrowser


HOST = "127.0.0.1"
PORT = 8765
URL = f"http://{HOST}:{PORT}/"
ROOT = Path(__file__).resolve().parent


class WhiteboardServer(ThreadingHTTPServer):
    allow_reuse_address = False

    def server_bind(self) -> None:
        if hasattr(socket, "SO_EXCLUSIVEADDRUSE"):
            self.socket.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        super().server_bind()


def existing_whiteboard() -> bool:
    try:
        with urlopen(URL, timeout=1) as response:
            return "<title>白板" in response.read(4096).decode("utf-8", errors="ignore")
    except OSError:
        return False


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--no-browser", action="store_true", help="Only start the server")
    args = parser.parse_args()

    if existing_whiteboard():
        print(f"Whiteboard is already running: {URL}")
        if not args.no_browser:
            webbrowser.open(URL)
        return 0

    handler = partial(SimpleHTTPRequestHandler, directory=str(ROOT))
    try:
        server = WhiteboardServer((HOST, PORT), handler)
    except OSError as error:
        if existing_whiteboard():
            print(f"Whiteboard is already running: {URL}")
            if not args.no_browser:
                webbrowser.open(URL)
            return 0
        print(f"Cannot start whiteboard on port {PORT}: {error}", file=sys.stderr)
        return 1

    print(f"Whiteboard is running: {URL}", flush=True)
    print("Close this window or press Ctrl+C to stop the server.", flush=True)
    if not args.no_browser:
        opener = Timer(0.2, webbrowser.open, args=(URL,))
        opener.daemon = True
        opener.start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
