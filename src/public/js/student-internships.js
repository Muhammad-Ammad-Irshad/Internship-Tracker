(function () {
  const form = document.querySelector('[data-internship-search]');
  const resultsContainer = document.querySelector('[data-internship-results]');
  const skeleton = document.querySelector('[data-internship-skeleton]');
  const pagination = document.querySelector('[data-internship-pagination]');
  const count = document.querySelector('[data-results-count]');
  const summary = document.querySelector('[data-results-summary]');
  if (!form || !resultsContainer || !skeleton || !pagination) {
    return;
  }

  const locationValue = form.querySelector('[data-location-filter-value]');
  const skillValue = form.querySelector('[data-skill-filter-value]');
  const pageValue = form.querySelector('[data-page-value]');
  let requestNumber = 0;
  let debounceTimer;

  function makeElement(tag, className, text) {
    const element = document.createElement(tag);
    if (className) {
      element.className = className;
    }
    if (text !== undefined) {
      element.textContent = text;
    }
    return element;
  }

  function updateIcons() {
    if (window.lucide) {
      window.lucide.createIcons();
    }
  }

  function renderCards(internships) {
    resultsContainer.replaceChildren();
    if (!internships.length) {
      const empty = makeElement('div', 'empty-state student-empty-state student-search-empty');
      const icon = makeElement('span', 'empty-state-icon');
      const iconElement = makeElement('i');
      iconElement.dataset.lucide = 'search-x';
      icon.append(iconElement);
      empty.append(
        icon,
        makeElement('h3', '', 'No matching internships'),
        makeElement('p', '', 'Try adjusting your search or filters to find another opportunity.')
      );
      resultsContainer.append(empty);
      return;
    }

    const grid = makeElement('div', 'student-internship-grid');
    internships.forEach((internship) => {
      const card = makeElement('article', 'card student-internship-card');
      const heading = makeElement('div', 'student-internship-card-heading');
      const titleWrap = document.createElement('div');
      const company = makeElement('span', 'eyebrow', internship.company.name);
      const title = document.createElement('h2');
      const titleLink = makeElement('a', '', internship.title);
      titleLink.href = `/student/internships/${encodeURIComponent(internship.id)}`;
      title.append(titleLink);
      const mark = makeElement('span', 'student-company-mark');
      const markIcon = makeElement('i');
      markIcon.dataset.lucide = 'building-2';
      mark.append(markIcon);
      titleWrap.append(company, title);
      heading.append(titleWrap, mark);

      const description = makeElement('p', 'student-internship-description', internship.description);
      const tags = makeElement('div', 'tag-list');
      (internship.required_skills || []).forEach((skill) => {
        tags.append(makeElement('span', 'tag-chip', skill));
      });

      const meta = makeElement('div', 'student-internship-meta');
      [
        ['map-pin', internship.location],
        ['users-round', `${internship.positions} position${internship.positions === 1 ? '' : 's'}`]
      ].forEach(([iconName, label]) => {
        const item = makeElement('span');
        const icon = makeElement('i');
        icon.dataset.lucide = iconName;
        item.append(icon, document.createTextNode(label));
        meta.append(item);
      });
      const deadline = makeElement('span');
      const clockIcon = makeElement('i');
      clockIcon.dataset.lucide = 'clock-3';
      const time = makeElement('time', '', new Date(internship.closes_at).toLocaleDateString());
      time.dataset.countdown = '';
      time.dataset.closesAt = internship.closes_at;
      deadline.append(clockIcon, time);
      meta.append(deadline);

      const link = makeElement('a', 'button button-secondary student-internship-link', 'View opportunity');
      link.href = `/student/internships/${encodeURIComponent(internship.id)}`;
      const linkIcon = makeElement('i');
      linkIcon.dataset.lucide = 'arrow-up-right';
      link.append(linkIcon);
      card.append(heading, description, tags, meta, link);
      grid.append(card);
    });
    resultsContainer.append(grid);
    updateIcons();
    updateCountdowns();
  }

  function createPageLink(label, page) {
    const link = makeElement('a', 'button button-secondary button-small', label);
    link.href = '#';
    link.dataset.pageLink = '';
    link.dataset.page = String(page);
    return link;
  }

  function renderPagination(data) {
    pagination.replaceChildren();
    if (data.hasPrevious) {
      pagination.append(createPageLink('Previous', data.page - 1));
    }
    pagination.append(makeElement('span', '', `Page ${data.page} of ${data.totalPages}`));
    if (data.hasNext) {
      pagination.append(createPageLink('Next', data.page + 1));
    }
  }

  function updateCountdowns() {
    document.querySelectorAll('[data-countdown]').forEach((element) => {
      const closesAt = new Date(element.dataset.closesAt);
      const remaining = closesAt.getTime() - Date.now();
      if (!Number.isFinite(remaining) || remaining <= 0) {
        element.textContent = 'Deadline passed';
        return;
      }
      const totalHours = Math.floor(remaining / (60 * 60 * 1000));
      const days = Math.floor(totalHours / 24);
      const hours = totalHours % 24;
      element.textContent = days > 0
        ? `Closes in ${days}d ${hours}h`
        : `Closes in ${Math.max(totalHours, 1)}h`;
    });
  }

  async function search(page) {
    pageValue.value = String(page || 1);
    const currentRequest = ++requestNumber;
    const params = new URLSearchParams(new FormData(form));
    skeleton.hidden = false;
    resultsContainer.hidden = true;
    try {
      const response = await window.fetch(`/student/internships/search?${params.toString()}`, {
        headers: { Accept: 'application/json' }
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Search could not be completed.');
      }
      if (currentRequest !== requestNumber) {
        return;
      }
      renderCards(data.internships);
      renderPagination(data);
      count.textContent = `${data.total} ${data.total === 1 ? 'opportunity' : 'opportunities'}`;
      summary.textContent = `Showing page ${data.page} of ${data.totalPages}`;
      const paramsForUrl = new URLSearchParams(params);
      paramsForUrl.delete('page');
      const query = paramsForUrl.toString();
      window.history.replaceState({}, '', `/student/internships${query ? `?${query}&page=${data.page}` : `?page=${data.page}`}`);
    } catch (error) {
      if (currentRequest === requestNumber) {
        const alert = makeElement('p', 'student-search-error', error.message);
        alert.setAttribute('role', 'alert');
        resultsContainer.replaceChildren(alert);
        resultsContainer.hidden = false;
      }
    } finally {
      if (currentRequest === requestNumber) {
        skeleton.hidden = true;
        resultsContainer.hidden = false;
      }
    }
  }

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    search(1);
  });
  form.querySelector('[name="q"]').addEventListener('input', () => {
    window.clearTimeout(debounceTimer);
    debounceTimer = window.setTimeout(() => search(1), 300);
  });
  form.querySelector('[name="sort"]').addEventListener('change', () => search(1));
  form.addEventListener('click', (event) => {
    const chip = event.target.closest('[data-filter-chip]');
    if (!chip) {
      return;
    }
    const field = chip.dataset.filterChip === 'location' ? locationValue : skillValue;
    field.value = chip.dataset.filterValue;
    form.querySelectorAll(`[data-filter-chip="${chip.dataset.filterChip}"]`).forEach((item) => {
      item.classList.toggle('is-active', item === chip);
    });
    search(1);
  });
  pagination.addEventListener('click', (event) => {
    const link = event.target.closest('[data-page-link]');
    if (!link) {
      return;
    }
    event.preventDefault();
    search(Number(link.dataset.page));
  });
  updateCountdowns();
  window.setInterval(updateCountdowns, 60 * 1000);
}());
