
const container = document.getElementById('timeline');
const filters = document.getElementById('filters');
const themeBtn = document.getElementById('theme-btn');

function getIcon(provider) {
  return 'assets/providers/' + provider + '.svg';
}

function render(filter) {
  container.innerHTML = '';
  const filtered = timelineData
    .filter(d => filter === 'all' ? true : d.type === filter)
    .sort((a, b) => new Date(b.date) - new Date(a.date));

  let currentYear = '';
  
  filtered.forEach(d => {
    const year = d.date.split('-')[0];
    if (year !== currentYear) {
      currentYear = year;
      const marker = document.createElement('div');
      marker.className = 'year-marker';
      marker.innerText = year;
      container.appendChild(marker);
    }
    
    const card = document.createElement('div');
    card.className = 'event-card';
    card.innerHTML = `
      <div class="event-header">
        <div class="event-title">
          <div class="provider-icon"><img src="${getIcon(d.provider)}" alt="${d.company}" onerror="this.src='assets/providers/thinking-machines.png'"></div>
          <div class="model-info">
            <h3>${d.model}</h3>
            <span class="company-name">${d.company}</span>
          </div>
        </div>
        <div class="event-date">${d.date}</div>
      </div>
      <p class="event-desc">${d.desc}</p>
    `;
    container.appendChild(card);
  });
}

filters.addEventListener('click', (e) => {
  if (e.target.tagName === 'BUTTON') {
    filters.querySelectorAll('button').forEach(b => b.classList.remove('active'));
    e.target.classList.add('active');
    render(e.target.dataset.filter);
  }
});

themeBtn.addEventListener('click', () => {
  const current = document.documentElement.getAttribute('data-mode');
  const next = current === 'dark' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-mode', next);
});

render('all');
