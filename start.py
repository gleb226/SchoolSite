"""Single entry point - starts Flask + Telegram bot"""
import os
import sys
import threading
import logging
from dotenv import load_dotenv

load_dotenv()

logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s [%(levelname)s] %(name)s: %(message)s',
    handlers=[logging.StreamHandler(sys.stdout)]
)
logger = logging.getLogger(__name__)


def start_telegram_bot():
    bot_token = os.environ.get('BOT_TOKEN', '').strip()
    if not bot_token:
        logger.warning('BOT_TOKEN not set - Telegram bot disabled')
        return
    import tempfile
    lock_path = os.path.join(tempfile.gettempdir(), f'schoolsite_bot_{bot_token[:8]}.lock')
    if os.path.exists(lock_path):
        age = os.path.getmtime(lock_path)
        import time as _time
        if _time.time() - age > 60:
            logger.warning('Removing stale bot lock file (process likely crashed).')
            try:
                os.remove(lock_path)
            except Exception:
                pass
    try:
        import asyncio
        from app.bot.telegram_bot import run_bot
        loop = asyncio.new_event_loop()
        asyncio.set_event_loop(loop)
        loop.run_until_complete(run_bot())
    except Exception as e:
        logger.error(f'Telegram bot error: {e}')


def _ensure_local_ssl_cert():
    cert_dir = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'certs')
    cert_path = os.path.join(cert_dir, 'cert.pem')
    key_path = os.path.join(cert_dir, 'key.pem')
    if os.path.exists(cert_path) and os.path.exists(key_path):
        return (cert_path, key_path)
    try:
        import ipaddress
        import socket
        from datetime import datetime, timedelta, timezone
        from cryptography import x509
        from cryptography.x509.oid import NameOID
        from cryptography.hazmat.primitives import hashes, serialization
        from cryptography.hazmat.primitives.asymmetric import rsa

        os.makedirs(cert_dir, exist_ok=True)
        key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
        subject = issuer = x509.Name([
            x509.NameAttribute(NameOID.COMMON_NAME, 'localhost'),
            x509.NameAttribute(NameOID.ORGANIZATION_NAME, 'Uzhhorod Lyceum 3 Local'),
        ])
        san_list = [
            x509.DNSName('localhost'),
            x509.IPAddress(ipaddress.IPv4Address('127.0.0.1')),
        ]
        try:
            lan_ip = socket.gethostbyname(socket.gethostname())
            if lan_ip and lan_ip != '127.0.0.1':
                san_list.append(x509.IPAddress(ipaddress.IPv4Address(lan_ip)))
        except Exception:
            pass

        now = datetime.now(timezone.utc)
        cert = (
            x509.CertificateBuilder()
            .subject_name(subject)
            .issuer_name(issuer)
            .public_key(key.public_key())
            .serial_number(x509.random_serial_number())
            .not_valid_before(now - timedelta(days=1))
            .not_valid_after(now + timedelta(days=365))
            .add_extension(x509.SubjectAlternativeName(san_list), critical=False)
            .sign(key, hashes.SHA256())
        )
        with open(key_path, 'wb') as f:
            f.write(key.private_bytes(
                encoding=serialization.Encoding.PEM,
                format=serialization.PrivateFormat.TraditionalOpenSSL,
                encryption_algorithm=serialization.NoEncryption(),
            ))
        with open(cert_path, 'wb') as f:
            f.write(cert.public_bytes(serialization.Encoding.PEM))
        logger.info(f'Generated local HTTPS certificate in {cert_dir}')
        return (cert_path, key_path)
    except Exception as e:
        logger.warning(f'Could not generate SSL cert ({e}), falling back to HTTP')
        return None


def main():
    try:
        import flask
    except ImportError:
        logger.info('Installing dependencies...')
        os.system(f'{sys.executable} -m pip install -r requirements.txt')

    from app import create_app
    from app.database import init_db, seed_data

    app = create_app()

    with app.app_context():
        init_db()
        seed_data()

    bot_thread = threading.Thread(target=start_telegram_bot, daemon=True)
    bot_thread.start()

    port = int(os.environ.get('PORT', 5000))
    use_https = os.environ.get('USE_HTTPS', '1').strip().lower() not in ('0', 'false', 'no')
    ssl_ctx = _ensure_local_ssl_cert() if (use_https and not os.environ.get('RENDER')) else None
    proto = 'https' if ssl_ctx else 'http'
    logger.info(f'Starting Flask on {proto}://localhost:{port}')
    app.run(host='0.0.0.0', port=port, debug=False, use_reloader=False, ssl_context=ssl_ctx)


if __name__ == '__main__':
    main()
