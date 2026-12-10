

document.addEventListener('DOMContentLoaded', () => {

    initFlashAlerts();

    initInstantNavigation();
});

function initFlashAlerts() {
    const alerts = document.querySelectorAll('.alert');
    alerts.forEach(alert => {
        setTimeout(() => {
            alert.style.transition = 'opacity 0.5s ease';
            alert.style.opacity = '0';
            setTimeout(() => alert.remove(), 500);
        }, 5000);
    });
}

function initInstantNavigation() {
    if (window._instantNavInitialized) return;
    window._instantNavInitialized = true;

    if (!window.fetch || !window.history || !window.DOMParser) return;

    document.addEventListener('click', (e) => {
        const link = e.target.closest('a');
        if (!link) return;

        const href = link.getAttribute('href');
        if (!href) return;

        if (
            href.startsWith('#') ||
            href.startsWith('javascript:') ||
            href.startsWith('mailto:') ||
            href.startsWith('tel:') ||
            link.getAttribute('target') === '_blank' ||
            link.hasAttribute('download') ||
            link.dataset.noSpa !== undefined
        ) {
            return;
        }

        let url;
        try {
            url = new URL(href, window.location.origin);
        } catch (_) {
            return;
        }
        if (url.origin !== window.location.origin) return;

        if (
            url.pathname.includes('/take') ||
            url.pathname.includes('/logout') ||
            window.location.pathname.includes('/take')
        ) {
            return;
        }

        e.preventDefault();
        loadPage(url.href, true);
    });

    window.addEventListener('popstate', () => {
        loadPage(window.location.href, false);
    });
}

let _isNavigating = false;

async function loadPage(urlStr, pushHistory) {
    if (_isNavigating) return;
    _isNavigating = true;

    let bar = document.getElementById('spa-progress-bar');
    if (!bar) {
        bar = document.createElement('div');
        bar.id = 'spa-progress-bar';
        bar.style.cssText = 'position:fixed;top:0;left:0;height:3px;background:linear-gradient(90deg,#4f46e5,#3b82f6,#10b981);z-index:99999;width:0%;transition:width 0.2s ease, opacity 0.3s ease;';
        document.body.appendChild(bar);
    }
    bar.style.opacity = '1';
    bar.style.width = '30%';

    try {
        const resp = await fetch(urlStr, {
            headers: { 'X-Requested-With': 'Spa-Navigate' },
            credentials: 'same-origin'
        });

        bar.style.width = '70%';

        if (!resp.ok) {

            window.location.href = urlStr;
            return;
        }

        const htmlText = await resp.text();
        const parser = new DOMParser();
        const newDoc = parser.parseFromString(htmlText, 'text/html');

        const newMain = newDoc.querySelector('main.main-content');
        const currentMain = document.querySelector('main.main-content');

        if (!newMain || !currentMain) {
            window.location.href = urlStr;
            return;
        }

        const loadedScriptSrcs = new Set(
            Array.from(document.head.querySelectorAll('script[src]')).map(s => s.src)
        );
        const newHeadScripts = Array.from(newDoc.head.querySelectorAll('script[src]'));
        if (newHeadScripts.some(s => !loadedScriptSrcs.has(s.src))) {
            window.location.href = urlStr;
            return;
        }

        document.head.querySelectorAll('[data-spa-head="1"]').forEach(el => el.remove());
        const existingLinks = new Set(
            Array.from(document.head.querySelectorAll('link[rel="stylesheet"]')).map(l => l.href)
        );
        Array.from(newDoc.head.querySelectorAll('link[rel="stylesheet"], style')).forEach(el => {
            if (el.tagName === 'LINK') {
                if (!existingLinks.has(el.href)) {
                    const clone = el.cloneNode(true);
                    clone.setAttribute('data-spa-head', '1');
                    document.head.appendChild(clone);
                }
            } else {
                const text = el.textContent || '';
                if (!text.includes('html[data-theme="dark"]')) {
                    const clone = document.createElement('style');
                    clone.setAttribute('data-spa-head', '1');
                    clone.textContent = text;
                    document.head.appendChild(clone);
                }
            }
        });

        if (newDoc.title) {
            document.title = newDoc.title;
        }

        currentMain.style.transition = 'opacity 0.12s ease';
        currentMain.style.opacity = '0.3';

        setTimeout(() => {
            currentMain.innerHTML = newMain.innerHTML;
            currentMain.style.opacity = '1';

            updateActiveMenu(urlStr);

            if (pushHistory) {
                history.pushState(null, '', urlStr);
            }
            window.scrollTo({ top: 0, behavior: 'instant' });

            executeScripts(currentMain);

            if (window.renderMathInElement) {
                try {
                    renderMathInElement(currentMain, {
                        delimiters: [
                            {left: '$$', right: '$$', display: true},
                            {left: '$', right: '$', display: false},
                            {left: '\\(', right: '\\)', display: false},
                            {left: '\\[', right: '\\]', display: true}
                        ],
                        strict: false,
                        throwOnError: false
                    });
                } catch(_) {}
            }

            initFlashAlerts();

            bar.style.width = '100%';
            setTimeout(() => {
                bar.style.opacity = '0';
                setTimeout(() => { bar.style.width = '0%'; }, 300);
            }, 150);

            _isNavigating = false;
        }, 120);

    } catch (err) {
        console.warn('SPA navigation failed, falling back to full reload:', err);
        window.location.href = urlStr;
    }
}

function updateActiveMenu(urlStr) {
    try {
        const u = new URL(urlStr, window.location.origin);
        document.querySelectorAll('nav a').forEach(a => {
            try {
                const aUrl = new URL(a.getAttribute('href'), window.location.origin);
                if (aUrl.pathname === u.pathname) {
                    a.classList.add('active');
                } else if (aUrl.pathname !== '/') {
                    a.classList.remove('active');
                }
            } catch (_) {}
        });
    } catch (_) {}
}

function executeScripts(container) {
    const scripts = container.querySelectorAll('script');
    scripts.forEach(oldScript => {
        const newScript = document.createElement('script');
        Array.from(oldScript.attributes).forEach(attr => {
            newScript.setAttribute(attr.name, attr.value);
        });
        newScript.textContent = oldScript.textContent;
        oldScript.parentNode.replaceChild(newScript, oldScript);
    });
}
