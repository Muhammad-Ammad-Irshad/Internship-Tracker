(function () {
  const root = document.documentElement;
  const toastTypes = new Set(['success', 'error', 'warning', 'info']);
  const iconsByType = {
    success: 'circle-check',
    error: 'circle-alert',
    warning: 'triangle-alert',
    info: 'info'
  };
  let activeModalCleanup;

  function initializeTheme() {
    let theme = 'light';
    try {
      const savedTheme = window.localStorage.getItem('internship-tracker-theme');
      if (savedTheme === 'light' || savedTheme === 'dark') {
        theme = savedTheme;
      }
    } catch (error) {
      theme = 'light';
    }

    root.dataset.theme = theme;
    document.querySelectorAll('[data-theme-toggle]').forEach((button) => {
      button.setAttribute('aria-pressed', String(theme === 'dark'));
      button.addEventListener('click', () => {
        const nextTheme = root.dataset.theme === 'dark' ? 'light' : 'dark';
        root.dataset.theme = nextTheme;
        button.setAttribute('aria-pressed', String(nextTheme === 'dark'));
        try {
          window.localStorage.setItem('internship-tracker-theme', nextTheme);
        } catch (error) {
          showToast('warning', 'Your theme preference could not be saved in this browser.');
        }
      });
    });
  }

  function removeToast(toast) {
    if (!toast || toast.dataset.removing === 'true') {
      return;
    }
    toast.dataset.removing = 'true';
    toast.classList.add('is-leaving');
    window.setTimeout(() => toast.remove(), 180);
  }

  function scheduleToastDismiss(toast, delay) {
    const timer = window.setTimeout(() => removeToast(toast), delay || 5000);
    toast.addEventListener('mouseenter', () => window.clearTimeout(timer), { once: true });
  }

  function showToast(type, message) {
    const toastType = toastTypes.has(type) ? type : 'info';
    const region = document.querySelector('[data-toast-region]') || createToastRegion();
    const toast = document.createElement('div');
    const icon = document.createElement('i');
    const text = document.createElement('span');
    const dismiss = document.createElement('button');
    const dismissIcon = document.createElement('i');

    toast.className = `toast toast-${toastType}`;
    toast.setAttribute('role', toastType === 'error' ? 'alert' : 'status');
    icon.setAttribute('data-lucide', iconsByType[toastType]);
    text.textContent = String(message);
    dismiss.className = 'toast-dismiss';
    dismiss.type = 'button';
    dismiss.setAttribute('aria-label', 'Dismiss notification');
    dismissIcon.setAttribute('data-lucide', 'x');
    dismiss.appendChild(dismissIcon);
    dismiss.addEventListener('click', () => removeToast(toast));
    toast.append(icon, text, dismiss);
    region.appendChild(toast);
    initializeIcons();
    scheduleToastDismiss(toast);
    return toast;
  }

  function createToastRegion() {
    const region = document.createElement('div');
    region.className = 'toast-region';
    region.dataset.toastRegion = '';
    region.setAttribute('aria-live', 'polite');
    region.setAttribute('aria-relevant', 'additions text');
    document.body.appendChild(region);
    return region;
  }

  function initializeFlashToasts() {
    document.querySelectorAll('[data-flash-toast]').forEach((toast) => {
      const dismiss = toast.querySelector('[data-toast-dismiss]');
      if (dismiss) {
        dismiss.addEventListener('click', () => removeToast(toast));
      }
      scheduleToastDismiss(toast);
    });
  }

  function openConfirmModal(options) {
    const modal = document.querySelector('[data-confirm-modal]');
    if (!modal) {
      return Promise.resolve(false);
    }

    if (activeModalCleanup) {
      activeModalCleanup(false);
    }

    const title = modal.querySelector('[data-modal-title]');
    const message = modal.querySelector('[data-modal-message]');
    const confirmButton = modal.querySelector('[data-modal-confirm]');
    const cancelButtons = modal.querySelectorAll('[data-modal-cancel]');
    const previousFocus = document.activeElement;
    const settings = options || {};

    title.textContent = settings.title || 'Confirm action';
    message.textContent = settings.message || 'Are you sure you want to continue?';
    confirmButton.textContent = settings.confirmText || 'Confirm';
    modal.hidden = false;
    confirmButton.focus();

    return new Promise((resolve, reject) => {
      let finished = false;

      function finish(confirmed) {
        if (finished) {
          return;
        }
        finished = true;
        modal.hidden = true;
        modal.removeEventListener('click', onBackdropClick);
        document.removeEventListener('keydown', onKeydown);
        confirmButton.removeEventListener('click', onConfirm);
        cancelButtons.forEach((button) => button.removeEventListener('click', onCancel));
        activeModalCleanup = null;
        if (previousFocus && typeof previousFocus.focus === 'function') {
          previousFocus.focus();
        }
        if (!confirmed) {
          resolve(false);
          return;
        }

        try {
          const result = typeof settings.onConfirm === 'function'
            ? settings.onConfirm()
            : undefined;
          Promise.resolve(result).then(() => resolve(true), reject);
        } catch (error) {
          reject(error);
        }
      }

      function onConfirm() {
        finish(true);
      }

      function onCancel() {
        finish(false);
      }

      function onBackdropClick(event) {
        if (event.target === modal) {
          finish(false);
        }
      }

      function onKeydown(event) {
        if (event.key === 'Escape') {
          finish(false);
        }
      }

      activeModalCleanup = finish;
      confirmButton.addEventListener('click', onConfirm);
      cancelButtons.forEach((button) => button.addEventListener('click', onCancel));
      modal.addEventListener('click', onBackdropClick);
      document.addEventListener('keydown', onKeydown);
    });
  }

  function debounce(fn, ms) {
    let timer;
    return function debounced() {
      const context = this;
      const args = arguments;
      window.clearTimeout(timer);
      timer = window.setTimeout(() => fn.apply(context, args), ms);
    };
  }

  function initializeSidebar() {
    const sidebar = document.querySelector('[data-sidebar]');
    const toggle = document.querySelector('[data-sidebar-toggle]');
    const overlay = document.querySelector('[data-sidebar-overlay]');
    if (!sidebar || !toggle || !overlay) {
      return;
    }

    function setOpen(open) {
      sidebar.classList.toggle('is-open', open);
      overlay.hidden = !open;
      toggle.setAttribute('aria-expanded', String(open));
      toggle.setAttribute('aria-label', open ? 'Close navigation' : 'Open navigation');
    }

    toggle.addEventListener('click', () => {
      setOpen(!sidebar.classList.contains('is-open'));
    });
    overlay.addEventListener('click', () => setOpen(false));
    sidebar.querySelectorAll('.nav-link').forEach((link) => {
      link.addEventListener('click', (event) => {
        if (window.matchMedia('(max-width: 900px)').matches) {
          setOpen(false);
        }
      });
    });
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    });
  }

  function initializePlaceholderNavigation() {
    document.querySelectorAll('[data-placeholder-navigation]').forEach((link) => {
      link.addEventListener('click', (event) => {
        event.preventDefault();
        showToast('info', 'This section is coming soon.');
      });
    });
  }

  function validationMessage(input) {
    if (input.validity.valueMissing) {
      return 'This field is required.';
    }
    if (input.validity.typeMismatch) {
      return 'Enter a valid email address.';
    }
    if (input.validity.tooShort) {
      return `Use at least ${input.minLength} characters.`;
    }
    if (input.validity.patternMismatch) {
      return input.title || 'Enter a valid value.';
    }
    return '';
  }

  function updateFieldValidation(input) {
    const field = input.closest('.form-field');
    const message = field && field.querySelector('[data-validation-message]');
    const invalid = !input.validity.valid;
    if (message) {
      message.textContent = invalid ? validationMessage(input) : '';
    }
    input.classList.toggle('is-invalid', invalid);
    input.setAttribute('aria-invalid', String(invalid));
    return invalid;
  }

  function initializeFormValidation() {
    document.querySelectorAll('[data-validate-form]').forEach((form) => {
      const fields = Array.from(form.querySelectorAll('input, select, textarea'));
      fields.forEach((field) => {
        field.addEventListener('input', () => updateFieldValidation(field));
        field.addEventListener('change', () => updateFieldValidation(field));
      });
      form.addEventListener('submit', (event) => {
        const invalidFields = fields.filter(updateFieldValidation);
        if (invalidFields.length) {
          event.preventDefault();
          invalidFields[0].focus();
        }
      });
    });
  }

  function initializePasswordToggles() {
    document.querySelectorAll('[data-password-toggle]').forEach((button) => {
      button.addEventListener('click', () => {
        const input = document.getElementById(button.getAttribute('aria-controls'));
        if (!input) {
          return;
        }
        const showPassword = input.type === 'password';
        input.type = showPassword ? 'text' : 'password';
        button.setAttribute('aria-label', showPassword ? 'Hide password' : 'Show password');
        button.setAttribute('aria-pressed', String(showPassword));
        button.querySelector('[data-password-show]').hidden = showPassword;
        button.querySelector('[data-password-hide]').hidden = !showPassword;
      });
    });
  }

  function initializeIcons() {
    if (window.lucide && typeof window.lucide.createIcons === 'function') {
      window.lucide.createIcons();
    }
  }

  initializeTheme();
  initializeSidebar();
  initializePlaceholderNavigation();
  initializeFlashToasts();
  initializeFormValidation();
  initializePasswordToggles();
  initializeIcons();
  window.showToast = showToast;
  window.openConfirmModal = openConfirmModal;
  window.debounce = debounce;
}());
