/* Shared header. Page-specific navigation stays in its own application. */
(function () {
  const sections = [
    ['archive', 'Video Archive'],
    ['framework', 'Cosmology Framework'],
    ['consultancy', 'Consultancy'],
    ['support', 'Support StP'],
    ['contact', 'Contact']
  ];
  const header = document.getElementById('siteHeader');
  if (!header) return;
  const isArchive = /(?:^|\/)stp\.html$/i.test(location.pathname);
  const current = header.dataset.currentSection || 'archive';
  const inner = document.createElement('div');
  inner.className = 'site-header-inner';
  const brand = document.createElement('div');
  brand.className = 'site-brand';
  const logo = document.createElement('img');
  logo.className = 'site-logo';
  logo.src = 'img/logo.jpg';
  logo.alt = '';
  logo.width = 44;
  logo.height = 44;
  const title = document.createElement('span');
  title.textContent = 'See the Pattern';
  brand.appendChild(logo);
  brand.appendChild(title);
  inner.appendChild(brand);
  const nav = document.createElement('nav');
  nav.className = 'site-nav';
  nav.setAttribute('aria-label', 'Main navigation');
  const links = sections.map(([id, label]) => {
    const a = document.createElement('a');
    if (id === 'framework') {
      a.href = 'framework.html';
    } else if (id === 'archive' && !isArchive) {
      a.href = 'stp.html';
    } else {
      a.href = (isArchive ? '' : 'stp.html') + '#' + id;
    }
    a.dataset.section = id;
    a.textContent = label;
    nav.appendChild(a);
    return a;
  });
  inner.appendChild(nav);
  header.appendChild(inner);

  function setActive(section) {
    const activeSection = section === 'detail' ? 'archive' : section;
    links.forEach(link => {
      const active = link.dataset.section === activeSection;
      link.classList.toggle('active', active);
      if (active) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    });
  }

  function bindNavigation(onNavigate) {
    document.querySelectorAll('a[data-section]').forEach(link => link.addEventListener('click', e => {
      // The framework is a separate document, with the same shared header.
      if (link.dataset.section === 'framework') return;
      // Preserve opening links in new tabs/windows using browser modifiers.
      if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || (e.button && e.button !== 0)) return;
      e.preventDefault();
      onNavigate(link.dataset.section);
      window.scrollTo(0, 0);
    }));
  }

  window.StPSite = { setActive, bindNavigation };
  setActive(current);
})();
