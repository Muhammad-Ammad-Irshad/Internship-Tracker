(function () {
  const menu = document.querySelector('[data-notification-menu]');
  const toggle = document.querySelector('[data-notification-toggle]');
  const dropdown = document.querySelector('[data-notification-dropdown]');
  const list = document.querySelector('[data-notification-list]');
  const countBadge = document.querySelector('[data-notification-count]');
  const readAllButton = document.querySelector('[data-notifications-read-all]');
  if (!menu || !toggle || !dropdown || !list || !countBadge || !window.io) {
    return;
  }

  let unreadCount = Number(countBadge.dataset.unreadCount || countBadge.textContent) || 0;
  let notifications = [];
  let liveNotifications = [];

  function safeLink(value) {
    return typeof value === 'string' && value.startsWith('/') && !value.startsWith('//')
      ? value
      : '/';
  }

  function normalizeNotification(value) {
    const raw = value || {};
    return {
      id: Number(raw.id || raw.notificationId),
      message: String(raw.message || 'You have a new notification.'),
      internshipTitle: String(raw.internshipTitle || ''),
      status: String(raw.status || ''),
      link: safeLink(raw.link),
      createdAt: raw.createdAt || raw.created_at || new Date().toISOString(),
      isRead: Boolean(raw.isRead !== undefined ? raw.isRead : raw.is_read)
    };
  }

  function setUnreadCount(value) {
    unreadCount = Math.max(0, Number(value) || 0);
    countBadge.textContent = unreadCount > 99 ? '99+' : String(unreadCount);
    countBadge.dataset.unreadCount = String(unreadCount);
    countBadge.hidden = unreadCount === 0;
    toggle.setAttribute('aria-label', `Notifications, ${unreadCount} unread`);
  }

  function formatDate(value) {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? '' : date.toLocaleString();
  }

  function renderNotifications() {
    list.replaceChildren();
    if (!notifications.length) {
      const empty = document.createElement('p');
      empty.className = 'notification-empty';
      empty.textContent = 'You are all caught up.';
      list.append(empty);
      return;
    }

    notifications.forEach((notification) => {
      const link = document.createElement('a');
      link.className = `notification-item${notification.isRead ? '' : ' is-unread'}`;
      link.href = notification.link;
      link.dataset.notificationLink = '';
      link.dataset.notificationId = String(notification.id);
      link.dataset.notificationTarget = notification.link;

      const copy = document.createElement('span');
      copy.className = 'notification-item-copy';
      const message = document.createElement('strong');
      message.textContent = notification.message;
      const title = document.createElement('small');
      title.textContent = notification.internshipTitle;
      const date = document.createElement('small');
      date.textContent = formatDate(notification.createdAt);
      copy.append(message);
      if (notification.internshipTitle) {
        copy.append(title);
      }
      copy.append(date);
      const unreadMark = document.createElement('span');
      unreadMark.className = 'notification-unread-mark';
      unreadMark.setAttribute('aria-hidden', 'true');
      link.append(copy, unreadMark);
      list.append(link);
    });
  }

  function mergeNotifications(serverNotifications) {
    const unique = new Map();
    [...serverNotifications.map(normalizeNotification), ...liveNotifications].forEach((item) => {
      if (Number.isInteger(item.id) && item.id > 0) {
        unique.set(item.id, item);
      }
    });
    notifications = [...unique.values()]
      .sort((left, right) => new Date(right.createdAt) - new Date(left.createdAt))
      .slice(0, 10);
    renderNotifications();
  }

  async function loadNotifications() {
    try {
      const response = await window.fetch('/notifications', {
        headers: { Accept: 'application/json' }
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Notifications could not be loaded.');
      }
      const serverNotifications = data.notifications || [];
      mergeNotifications(serverNotifications);
      const serverIds = new Set(serverNotifications.map((item) => Number(item.id)));
      const unreadLiveNotifications = liveNotifications.filter((item) => (
        !item.isRead && !serverIds.has(item.id)
      )).length;
      setUnreadCount((Number(data.unreadCount) || 0) + unreadLiveNotifications);
    } catch (error) {
      const message = document.createElement('p');
      message.className = 'notification-empty';
      message.textContent = 'Notifications could not be loaded.';
      list.replaceChildren(message);
      if (window.showToast) {
        window.showToast('error', error.message);
      }
    }
  }

  async function markAsRead(notification) {
    const response = await window.fetch(
      `/notifications/${encodeURIComponent(notification.id)}/read`,
      { method: 'POST', headers: { Accept: 'application/json' } }
    );
    if (!response.ok) {
      throw new Error('This notification could not be marked as read.');
    }
    if (!notification.isRead) {
      notification.isRead = true;
      setUnreadCount(unreadCount - 1);
      renderNotifications();
    }
  }

  function receiveNotification(payload) {
    const notification = normalizeNotification(payload);
    if (!Number.isInteger(notification.id) || notification.id < 1) {
      return;
    }
    if (notifications.some((item) => item.id === notification.id)) {
      return;
    }
    liveNotifications = [
      notification,
      ...liveNotifications.filter((item) => item.id !== notification.id)
    ].slice(0, 10);
    notifications = [
      notification,
      ...notifications.filter((item) => item.id !== notification.id)
    ].slice(0, 10);
    if (!notification.isRead) {
      setUnreadCount(unreadCount + 1);
    }
    renderNotifications();
    if (window.showToast) {
      window.showToast('info', notification.message);
    }
  }

  toggle.addEventListener('click', () => {
    const isOpen = !dropdown.hidden;
    dropdown.hidden = isOpen;
    toggle.setAttribute('aria-expanded', String(!isOpen));
    if (!isOpen) {
      loadNotifications();
    }
  });

  document.addEventListener('click', (event) => {
    if (!menu.contains(event.target)) {
      dropdown.hidden = true;
      toggle.setAttribute('aria-expanded', 'false');
    }
  });

  list.addEventListener('click', (event) => {
    const link = event.target.closest('[data-notification-link]');
    if (!link || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
      return;
    }
    const notification = notifications.find((item) => item.id === Number(link.dataset.notificationId));
    if (!notification || notification.isRead) {
      return;
    }
    event.preventDefault();
    markAsRead(notification)
      .catch((error) => {
        if (window.showToast) {
          window.showToast('error', error.message);
        }
      })
      .finally(() => {
        window.location.assign(safeLink(link.dataset.notificationTarget));
      });
  });

  readAllButton.addEventListener('click', async () => {
    readAllButton.disabled = true;
    try {
      const response = await window.fetch('/notifications/read-all', {
        method: 'POST',
        headers: { Accept: 'application/json' }
      });
      if (!response.ok) {
        throw new Error('Notifications could not be marked as read.');
      }
      notifications.forEach((item) => {
        item.isRead = true;
      });
      liveNotifications.forEach((item) => {
        item.isRead = true;
      });
      setUnreadCount(0);
      renderNotifications();
    } catch (error) {
      if (window.showToast) {
        window.showToast('error', error.message);
      }
    } finally {
      readAllButton.disabled = false;
    }
  });

  const socket = window.io();
  socket.on('notification', receiveNotification);
  socket.on('connect_error', (error) => {
    if (window.showToast) {
      window.showToast('error', error.message || 'Live notifications are unavailable.');
    }
  });
  loadNotifications();
}());
