"""Local test mailbox: receives the worker's mail on 127.0.0.1:1025, shows it at http://127.0.0.1:8025.

For manual testing only. Mail stays in memory and is never forwarded to anyone.
Start the worker with SMTP_HOST=127.0.0.1 SMTP_PORT=1025 SMTP_SECURITY=none.
"""
import asyncio
from email import message_from_bytes, policy
from html import escape
import re

HOST, SMTP_PORT, WEB_PORT = "127.0.0.1", 1025, 8025
MAILS = []


async def smtp(reader, writer):
    async def say(text):
        writer.write(text.encode() + b"\r\n")
        await writer.drain()

    await say("220 test mailbox")
    try:
        while line := await reader.readline():
            command = line.strip().upper()
            if command == b"DATA":
                await say("354 end with .")
                lines = []
                while (line := await reader.readline()) not in (b".\r\n", b""):
                    lines.append(line[1:] if line.startswith(b"..") else line)
                MAILS.append(message_from_bytes(b"".join(lines), policy=policy.default))
                await say("250 stored")
            elif command == b"QUIT":
                await say("221 bye")
                break
            else:
                await say("250 ok")
    except ConnectionError:
        pass
    finally:
        writer.close()


def page():
    items = []
    for mail in reversed(MAILS):
        part = mail.get_body(("plain", "html"))
        # Links are escaped before they become anchors, so mail content cannot inject markup.
        body = re.sub(r"(https?://[^\s<]+)", r'<a href="\1" target="_blank">\1</a>', escape(part.get_content() if part else ""))
        items.append(f"<article><h2>{escape(str(mail['Subject']))}</h2><p>To: {escape(str(mail['To']))}</p><pre>{body}</pre></article>")
    style = "body{font-family:sans-serif;max-width:820px;margin:24px auto}article{border:1px solid #ccc;padding:12px;margin:12px 0}pre{white-space:pre-wrap}"
    return (f'<!doctype html><meta charset="utf-8"><meta http-equiv="refresh" content="5"><title>Test mailbox</title>'
            f"<style>{style}</style><h1>測試信箱（{len(MAILS)} 封）</h1>{''.join(items) or '<p>尚無信件</p>'}").encode()


async def web(reader, writer):
    while (await reader.readline()).strip():
        pass
    body = page()
    writer.write(b"HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nConnection: close\r\nContent-Length: "
                 + str(len(body)).encode() + b"\r\n\r\n" + body)
    await writer.drain()
    writer.close()


async def main():
    servers = [await asyncio.start_server(smtp, HOST, SMTP_PORT, limit=2 ** 20), await asyncio.start_server(web, HOST, WEB_PORT)]
    print(f"Test mailbox: http://{HOST}:{WEB_PORT}", flush=True)
    await asyncio.gather(*(server.serve_forever() for server in servers))


if __name__ == "__main__":
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        pass
