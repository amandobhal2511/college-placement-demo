'use strict';

const placementAssets = new URL('../assets/placements/', document.currentScript.src);

const navToggle = document.getElementById('mobileNavToggle');
const nav = document.getElementById('navLinks');
function setMenu(open) {
  nav.classList.toggle('nav-open', open);
  navToggle.setAttribute('aria-expanded', String(open));
}

navToggle.addEventListener('click', () => setMenu(navToggle.getAttribute('aria-expanded') !== 'true'));
nav.addEventListener('click', event => {
  if (event.target.closest('a')) setMenu(false);
});
document.addEventListener('click', event => {
  if (!nav.contains(event.target) && !navToggle.contains(event.target)) setMenu(false);
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && navToggle.getAttribute('aria-expanded') === 'true') {
    setMenu(false);
    navToggle.focus();
  }
});

const desktopNav = matchMedia('(min-width: 901px)');
desktopNav.addEventListener('change', () => setMenu(false));

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function placementImage(folder, file, width, height) {
  const img = element('img');
  img.src = new URL(folder + '/' + encodeURIComponent(file), placementAssets).href;
  img.alt = '';
  img.width = width;
  img.height = height;
  img.decoding = 'async';
  img.loading = 'lazy';
  return img;
}

function renderPlacements(data) {
  const companyNames = new Map(data.companies.map(company => [company.id, company.name]));
  const seen = new Set();
  const students = data.students.filter(student => {
    if (seen.has(student.id)) return false;
    seen.add(student.id);
    return true;
  });
  const affiliations = new Map(students.map(student => [
    student.id,
    [...new Set(student.companyIds)].filter(id => companyNames.has(id))
  ]));
  const grouped = data.companies.map(company => ({
    ...company,
    students: students.filter(student => affiliations.get(student.id).includes(company.id))
  })).filter(company => company.students.length);
  const associationTotal = grouped.reduce((sum, company) => sum + company.students.length, 0);
  const featured = data.editionStudentIds.map(id => students.find(student => student.id === id)).filter(Boolean);
  const featuredIds = new Set(featured.map(student => student.id));
  const edition = document.getElementById('editionPortraits');
  const register = document.getElementById('studentRegister');
  const legend = document.getElementById('recruiterLegend');
  const units = document.getElementById('associationUnits');
  const heading = document.getElementById('studentRegisterTitle');
  const count = document.getElementById('registerCount');
  const status = document.getElementById('filterStatus');
  let selected = null;
  let highlighted = null;

  function studentEntry(student, inEdition) {
    const card = element('div', inEdition ? 'edition-student' : 'register-student');
    const photo = placementImage('portraits', student.portrait.file, student.portrait.width, student.portrait.height);
    photo.loading = inEdition ? 'eager' : 'lazy';
    if (!inEdition) card.dataset.companies = affiliations.get(student.id).join(' ');
    const caption = element('div', 'student-caption');
    caption.append(element('strong', '', student.name), element('span', '', affiliations.get(student.id).map(id => companyNames.get(id)).join(' · ')));
    card.append(photo, caption);
    return card;
  }

  function updateHighlights(companyId) {
    highlighted = companyId;
    const emphasis = highlighted || selected;
    units.querySelectorAll('.unit-group').forEach(group => {
      group.classList.toggle('is-muted', Boolean(emphasis) && group.dataset.company !== emphasis);
      group.classList.toggle('is-emphasized', group.dataset.company === emphasis);
    });
    register.querySelectorAll('.register-student').forEach(entry => {
      const match = highlighted && entry.dataset.companies.split(' ').includes(highlighted);
      entry.classList.toggle('is-matched', Boolean(match));
    });
  }

  function renderRegister() {
    const group = grouped.find(company => company.id === selected);
    const entries = group ? group.students : students.filter(student => !featuredIds.has(student.id));
    register.replaceChildren(...entries.map(student => studentEntry(student, false)));
    register.classList.toggle('is-filtered', Boolean(group));
    heading.textContent = group ? group.name + ' placements' : 'More students';
    count.textContent = entries.length + (entries.length === 1 ? ' student' : ' students');
    status.textContent = heading.textContent + '. ' + count.textContent + ' displayed.';
    legend.querySelectorAll('button').forEach(button => {
      button.setAttribute('aria-pressed', String((button.dataset.company || null) === selected));
    });
    updateHighlights(highlighted);
    if (motionAllowed.matches) {
      register.animate([{ opacity: .6 }, { opacity: 1 }], { duration: 220, easing: 'ease-out' });
    }
  }

  function addFilter(company) {
    const button = element('button', 'company-choice');
    button.type = 'button';
    button.setAttribute('aria-controls', 'studentRegister');
    if (company) {
      button.dataset.company = company.id;
      button.classList.add('tone-' + company.id);
      const mark = element('span', 'company-mark');
      mark.setAttribute('aria-hidden', 'true');
      const amount = company.students.length;
      button.append(mark, element('span', 'company-name', company.name), element('strong', 'company-total', amount));
      button.setAttribute('aria-label', company.name + ', ' + amount + (amount === 1 ? ' association' : ' associations'));
      button.addEventListener('pointerenter', event => {
        if (event.pointerType === 'mouse') updateHighlights(company.id);
      });
      button.addEventListener('pointerleave', () => updateHighlights(null));
    } else {
      button.classList.add('all-companies');
      button.textContent = 'All recruiters';
    }
    button.addEventListener('click', () => {
      const next = company?.id || null;
      if (selected === next) return;
      selected = next;
      renderRegister();
    });
    legend.append(button);
  }

  featured.forEach(student => edition.append(studentEntry(student, true)));
  document.getElementById('editionYear').textContent = data.year;
  document.getElementById('placementSummary').textContent =
    students.length + ' featured students / ' + associationTotal + ' recruiter associations';
  document.getElementById('posterSource').textContent =
    data.source + ' \u00b7 Figures cover the featured showcase.';

  units.style.setProperty('--association-total', associationTotal);
  addFilter(null);
  grouped.forEach(company => {
    const unitGroup = element('div', 'unit-group tone-' + company.id);
    unitGroup.dataset.company = company.id;
    unitGroup.style.setProperty('--unit-count', company.students.length);
    for (let i = 0; i < company.students.length; i++) unitGroup.append(element('span', 'unit'));
    units.append(unitGroup);
    addFilter(company);
  });

  document.body.classList.add('has-placement-edition');
  ['placementNav', 'placementEdition', 'placements'].forEach(id => { document.getElementById(id).hidden = false; });
  renderRegister();
}

function renderDepartments(data) {
  if (data.illustrativeOnly !== true || !data.departments.length) return;
  const scale = document.getElementById('departmentScale');
  const figure = document.getElementById('departmentFigure');
  const feature = document.getElementById('departmentFeature');
  const name = document.getElementById('departmentName');
  const count = document.getElementById('departmentCount');
  const rank = document.getElementById('departmentRank');
  const status = document.getElementById('departmentStatus');
  const departments = [...data.departments].sort((first, second) => second.placements - first.placements);
  const max = Math.max(5, Math.ceil(departments[0].placements / 5) * 5);
  const rows = [];
  let selected = 0;
  let shown = -1;
  let emphasisAnimation;

  scale.append(...Array.from({ length: 6 }, (_, i) => element('span', '', i * max / 5)));

  function showDepartment(index) {
    if (index === shown) return;
    const department = departments[index];
    shown = index;
    name.textContent = department.name;
    count.textContent = department.placements;
    rank.textContent = 'Rank ' + (index + 1) + ' of ' + departments.length;
    rows.forEach((button, row) => button.classList.toggle('is-emphasized', row === index));
    if (motionAllowed.matches) {
      emphasisAnimation?.cancel();
      emphasisAnimation = feature.animate([
        { opacity: .68, transform: 'translateY(3px)' },
        { opacity: 1, transform: 'translateY(0)' }
      ], { duration: 260, easing: 'ease-out' });
    }
  }

  departments.forEach((department, index) => {
    const button = element('button', 'department-row');
    button.type = 'button';
    button.setAttribute('aria-pressed', String(index === selected));
    button.setAttribute('aria-controls', 'departmentFeature');
    button.setAttribute('aria-label', department.name + ', ' + department.placements + ' illustrative placements');
    const bar = element('span', 'department-track');
    bar.setAttribute('aria-hidden', 'true');
    const fill = element('span', 'department-fill');
    fill.style.setProperty('--bar-width', (department.placements / max) * 100 + '%');
    bar.append(fill);
    button.append(element('span', 'department-row-name', department.name), bar, element('strong', '', department.placements));
    button.addEventListener('pointerenter', event => {
      if (event.pointerType === 'mouse') showDepartment(index);
    });
    button.addEventListener('pointerleave', () => showDepartment(selected));
    button.addEventListener('click', () => {
      selected = index;
      rows.forEach((row, rowIndex) => row.setAttribute('aria-pressed', String(rowIndex === selected)));
      showDepartment(index);
      status.textContent = name.textContent + '. ' + count.textContent + ' illustrative placements. ' + rank.textContent + '.';
    });
    rows.push(button);
  });
  figure.append(...rows);
  showDepartment(selected);
  document.getElementById('departmentPreview').hidden = false;
}

function renderLogos(data) {
  const shelf = document.getElementById('logoShelf');
  const extras = document.getElementById('additionalLogos');
  const panel = document.getElementById('recruiterPanel');
  const toggle = document.getElementById('recruiterToggle');
  const label = document.getElementById('recruiterToggleLabel');
  data.logos.forEach((logo, index) => {
    const target = index < 12 ? shelf : extras;
    const entry = element('li', 'logo-cell');
    const img = placementImage('logos', logo.file, logo.width, logo.height);
    entry.append(img, element('span', '', logo.name));
    target.append(entry);
  });
  toggle.hidden = extras.childElementCount === 0;
  toggle.addEventListener('click', () => {
    const open = toggle.getAttribute('aria-expanded') !== 'true';
    toggle.setAttribute('aria-expanded', String(open));
    panel.inert = !open;
    label.textContent = open ? 'Collapse recruiter directory' : 'Explore recruiter directory';
  });
  document.getElementById('recruiterShowcase').hidden = false;
}

const motionAllowed = matchMedia('(prefers-reduced-motion: no-preference)');
if (motionAllowed.matches && 'IntersectionObserver' in window) {
  const reveal = new IntersectionObserver(entries => {
    entries.forEach(({ target, isIntersecting }) => {
      if (!isIntersecting) return;
      target.classList.add('is-revealed');
      reveal.unobserve(target);
    });
  }, { threshold: .1 });
  document.querySelectorAll('[data-reveal]').forEach(target => reveal.observe(target));
}

async function loadPlacementShowcase() {
  const response = await fetch(new URL('showcase.json', placementAssets));
  if (!response.ok || !response.headers.get('content-type')?.includes('application/json')) return;

  const data = await response.json();
  renderPlacements(data.placements);
  renderDepartments(data.departments);
  renderLogos(data.recruiters);
}

void loadPlacementShowcase().catch(() => {
  // The account links stay available if the static showcase cannot be loaded.
});
