const RESULT_MAX = 20;
const HISTORY_KEY = 'my-picture-history';
const ARABIC_RE = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/;

const form = document.getElementById('generate-form');
const promptInput = document.getElementById('prompt');
const sizeSelect = document.getElementById('size');
const countSelect = document.getElementById('count');
const generateBtn = document.getElementById('generate-btn');
const btnText = generateBtn.querySelector('.btn-text');
const btnLoader = generateBtn.querySelector('.btn-loader');
const resultsGrid = document.getElementById('results');
const resultsTitle = document.getElementById('results-title');
const errorBox = document.getElementById('error-box');
const historyGrid = document.getElementById('history');
const historyEmpty = document.getElementById('history-empty');
const clearHistoryBtn = document.getElementById('clear-history');
const styleButtons = [...document.querySelectorAll('.style-btn')];
let selectedStyle = '';

function buildUrl(prompt, width, height, seed) {
  const encoded = encodeURIComponent(prompt);
  return `https://image.pollinations.ai/prompt/${encoded}?width=${width}&height=${height}&seed=${seed}&model=flux&nologo=true`;
}

async function translateArabicPrompt(prompt) {
  if (!ARABIC_RE.test(prompt)) return prompt;
  try {
    const endpoint = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(prompt)}&langpair=ar|en`;
    const response = await fetch(endpoint);
    if (!response.ok) throw new Error(`Translation request failed: ${response.status}`);
    const data = await response.json();
    const translated = data?.responseData?.translatedText?.trim();
    return translated || prompt;
  } catch (error) {
    console.warn('Arabic prompt translation failed; using the original prompt.', error);
    return prompt;
  }
}

function cleanEnglishPrompt(prompt) {
  return prompt
    .replace(/\b(?:i\s+want\s+(?:a\s+picture|an\s+image)\s+of|a\s+picture\s+of|an\s+image\s+of)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[\s.,!?;:—–-]+|[\s.,!?;:—–-]+$/g, '')
    .trim();
}

function reinforceGender(prompt) {
  const additions = [];
  if (/\b(?:man|male|boy|king|pharaoh|father|brother)\b/i.test(prompt)) {
    additions.push('masculine man, strong masculine facial features, male face');
  }
  if (/\b(?:woman|female|girl)\b/i.test(prompt)) {
    additions.push('feminine woman, female face');
  }
  return [prompt, ...additions].filter(Boolean).join(', ');
}

function imageCard(item) {
  const card = document.createElement('figure');
  card.className = 'image-card';
  const img = document.createElement('img');
  img.loading = 'lazy';
  img.alt = item.prompt;
  img.src = item.url;
  const skeleton = document.createElement('div');
  skeleton.className = 'skeleton';
  card.appendChild(skeleton);
  img.addEventListener('load', () => skeleton.remove());
  img.addEventListener('error', () => {
    skeleton.remove();
    card.classList.add('failed');
    const msg = document.createElement('div');
    msg.className = 'failed-msg';
    msg.textContent = 'تعذّر تحميل الصورة';
    card.appendChild(msg);
  });
  const caption = document.createElement('figcaption');
  caption.textContent = item.prompt;
  const actions = document.createElement('div');
  actions.className = 'actions';
  const open = document.createElement('a');
  open.href = item.url;
  open.target = '_blank';
  open.rel = 'noopener';
  open.textContent = '🔎 عرض كامل';
  const download = document.createElement('a');
  download.href = item.url;
  download.download = `my-picture-${Date.now()}.jpg`;
  download.textContent = '⬇️ تحميل';
  actions.append(open, download);
  caption.appendChild(actions);
  card.append(img, caption);
  return card;
}

function configureGrid(grid, sizeValue) {
  grid.classList.remove('landscape');
  if (parseSize(sizeValue).ratio > 1) grid.classList.add('landscape');
}

function parseSize(sizeValue) {
  const [width, height] = sizeValue.split('x').map(Number);
  return { width, height, ratio: width / height };
}

function renderHistory() {
  historyGrid.innerHTML = '';
  let items = [];
  try { items = JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]'); } catch { items = []; }
  historyEmpty.hidden = items.length > 0;
  clearHistoryBtn.hidden = items.length === 0;
  items.forEach(item => historyGrid.appendChild(imageCard(item)));
}

function saveToHistory(items) {
  let stored = [];
  try { stored = JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]'); } catch { stored = []; }
  localStorage.setItem(HISTORY_KEY, JSON.stringify([...items, ...stored].slice(0, RESULT_MAX)));
  renderHistory();
}

function setLoading(loading) {
  generateBtn.disabled = loading;
  btnText.hidden = loading;
  btnLoader.hidden = !loading;
}

function showError(message) {
  errorBox.textContent = message;
  errorBox.hidden = false;
}

styleButtons.forEach(button => {
  button.addEventListener('click', () => {
    const wasSelected = button.getAttribute('aria-pressed') === 'true';
    styleButtons.forEach(item => item.setAttribute('aria-pressed', 'false'));
    selectedStyle = wasSelected ? '' : (button.dataset.style || button.dataset.suffix || '');
    if (!wasSelected) button.setAttribute('aria-pressed', 'true');
  });
});

form.addEventListener('submit', async event => {
  event.preventDefault();
  errorBox.hidden = true;
  resultsGrid.innerHTML = '';
  const originalPrompt = promptInput.value.trim();
  if (!originalPrompt) {
    showError('الرجاء كتابة وصف للصورة أولاً.');
    return;
  }

  setLoading(true);
  try {
    const translatedPrompt = await translateArabicPrompt(originalPrompt);
    const cleanedPrompt = cleanEnglishPrompt(translatedPrompt);
    const promptWithGender = reinforceGender(cleanedPrompt);
    const promptActuallyUsed = [promptWithGender, selectedStyle].filter(Boolean).join(', ');
    const sizeValue = sizeSelect.value;
    const { width, height } = parseSize(sizeValue);
    const count = Number(countSelect.value);
    resultsTitle.hidden = false;
    configureGrid(resultsGrid, sizeValue);

    let usedPromptLine = document.getElementById('english-prompt-used');
    if (!usedPromptLine) {
      usedPromptLine = document.createElement('p');
      usedPromptLine.id = 'english-prompt-used';
      usedPromptLine.className = 'english-prompt-used';
      resultsTitle.insertAdjacentElement('afterend', usedPromptLine);
    }
    usedPromptLine.textContent = `الوصف الإنجليزي المستخدم: ${promptActuallyUsed}`;
    usedPromptLine.dir = 'auto';

    const generated = [];
    for (let i = 0; i < count; i++) {
      const item = {
        prompt: originalPrompt,
        url: buildUrl(promptActuallyUsed, width, height, Math.floor(Math.random() * 1e9)),
        seed: Date.now() + i,
      };
      resultsGrid.appendChild(imageCard(item));
      generated.push(item);
    }
    saveToHistory(generated);
  } catch (error) {
    console.error(error);
    showError('تعذّر إنشاء الصورة. تحقق من اتصالك بالإنترنت ثم حاول مجدداً.');
  } finally {
    setLoading(false);
  }
});

clearHistoryBtn.addEventListener('click', () => {
  localStorage.removeItem(HISTORY_KEY);
  renderHistory();
});

renderHistory();
