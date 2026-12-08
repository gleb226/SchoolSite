

class TestAntiCheat {
    constructor(options = {}) {
        this.maxViolations = options.maxViolations || 3;
        this.violations = 0;
        this.onViolation = options.onViolation || function() {};
        this.onDisqualify = options.onDisqualify || function() {};
        this.init();
    }

    init() {

        document.addEventListener('contextmenu', e => e.preventDefault());

        document.addEventListener('visibilitychange', () => {
            if (document.hidden) {
                this.recordViolation('Зміна вкладки або мінімізація браузера');
            }
        });

        window.addEventListener('blur', () => {
            this.recordViolation('Втрата фокусу вікна тестування');
        });

        document.addEventListener('keydown', e => {
            if ((e.ctrlKey || e.metaKey) && ['c', 'v', 'a', 'x', 'p', 'u', 's'].includes(e.key.toLowerCase())) {
                e.preventDefault();
            }
        });
    }

    recordViolation(reason) {
        this.violations++;
        this.onViolation(this.violations, reason);
        if (this.violations >= this.maxViolations) {
            this.onDisqualify();
        }
    }
}
