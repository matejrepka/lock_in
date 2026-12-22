// Get DOM elements
const websiteInput = document.getElementById('websiteInput');
const addButton = document.getElementById('addButton');
const blockCurrentButton = document.getElementById('blockCurrentButton');
const inputError = document.getElementById('inputError');
const blockedSitesDiv = document.getElementById('blockedSites');
const emptyMessage = document.getElementById('emptyMessage');

// Dialog elements
const timeLockDialog = document.getElementById('timeLockDialog');
const hoursInput = document.getElementById('hoursInput');
const minutesInput = document.getElementById('minutesInput');
const confirmLockBtn = document.getElementById('confirmLockBtn');
const cancelLockBtn = document.getElementById('cancelLockBtn');

const passwordDialog = document.getElementById('passwordDialog');
const passwordDialogTitle = document.getElementById('passwordDialogTitle');
const passwordDialogDesc = document.getElementById('passwordDialogDesc');
const passwordInput = document.getElementById('passwordInput');
const passwordError = document.getElementById('passwordError');
const confirmPasswordBtn = document.getElementById('confirmPasswordBtn');
const cancelPasswordBtn = document.getElementById('cancelPasswordBtn');

// Active dialog state (avoids re-attaching listeners on every open)
let activeLockTarget = null; // { website, tabId }
let activePasswordHandler = null; // (enteredPassword) => Promise<void>
let activePasswordCancelHandler = null; // () => void

// Initial load & live refresh every 30s while popup is open
loadBlockedSites();
setInterval(loadBlockedSites, 30000);

// Event listeners
addButton.addEventListener('click', addWebsite);
blockCurrentButton.addEventListener('click', blockCurrentSite);
websiteInput.addEventListener('input', clearInputError);
websiteInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    addWebsite();
  }
});

// Time lock dialog listeners (registered once)
confirmLockBtn.addEventListener('click', confirmTimeLock);
cancelLockBtn.addEventListener('click', closeTimeLockDialog);
timeLockDialog.addEventListener('click', (e) => {
  if (e.target === timeLockDialog) {
    closeTimeLockDialog();
  }
});
hoursInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') confirmTimeLock();
});
minutesInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') confirmTimeLock();
});

// Password dialog listeners (registered once)
confirmPasswordBtn.addEventListener('click', () => {
  if (activePasswordHandler) {
    activePasswordHandler(passwordInput.value);
  }
});
cancelPasswordBtn.addEventListener('click', closePasswordDialog);
passwordDialog.addEventListener('click', (e) => {
  if (e.target === passwordDialog) {
    closePasswordDialog();
  }
});
passwordInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && activePasswordHandler) {
    activePasswordHandler(passwordInput.value);
  }
});

// Close open dialogs with Escape
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (timeLockDialog.style.display === 'flex') closeTimeLockDialog();
    if (passwordDialog.style.display === 'flex') closePasswordDialog();
  }
});

function showInputError(message) {
  inputError.textContent = message;
  inputError.style.display = 'block';
}

function clearInputError() {
  inputError.textContent = '';
  inputError.style.display = 'none';
}

function cleanUrl(rawUrl) {
  let value = rawUrl.trim().toLowerCase();
  value = value.replace(/^(https?:\/\/)?(www\.)?/, '');
  value = value.split(/[/?#]/)[0];
  value = value.split(':')[0];
  value = value.replace(/\.+$/, '');
  return value;
}

function isValidDomain(domain) {
  return /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/.test(domain);
}

function formatRemaining(ms) {
  const totalMinutes = Math.max(1, Math.ceil(ms / (1000 * 60)));
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return `${hours}h ${minutes}m`;
}

async function hashPassword(password) {
  const data = new TextEncoder().encode(password);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

// Add a website from the text input
function addWebsite() {
  clearInputError();
  const website = cleanUrl(websiteInput.value);

  if (!website) {
    showInputError('Please enter a website domain (e.g., youtube.com).');
    return;
  }

  if (!isValidDomain(website)) {
    showInputError('Please enter a valid domain (e.g., youtube.com).');
    return;
  }

  chrome.storage.sync.get(['blockedSites'], (result) => {
    const blockedSites = result.blockedSites || [];

    if (blockedSites.includes(website)) {
      showInputError('This site is already blocked.');
      return;
    }

    showTimeLockDialog(website);
  });
}

// Block the currently active tab's domain
function blockCurrentSite() {
  clearInputError();

  chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
    if (!tabs || tabs.length === 0) {
      showInputError('Could not get the current tab.');
      return;
    }

    const currentTab = tabs[0];
    const url = currentTab.url || '';
    const unsupportedProtocols = [
      'chrome://',
      'chrome-extension://',
      'edge://',
      'about:',
      'devtools://',
      'file://',
      'view-source:'
    ];

    if (!url || unsupportedProtocols.some((prefix) => url.startsWith(prefix))) {
      showInputError('Cannot block this type of page.');
      return;
    }

    try {
      const domain = cleanUrl(new URL(url).hostname);

      if (!isValidDomain(domain)) {
        showInputError('Cannot block this address.');
        return;
      }

      chrome.storage.sync.get(['blockedSites'], (result) => {
        const blockedSites = result.blockedSites || [];

        if (blockedSites.includes(domain)) {
          showInputError('This site is already blocked.');
          return;
        }

        showTimeLockDialog(domain, currentTab.id);
      });
    } catch (error) {
      showInputError('Could not extract domain from URL.');
      console.error('Error extracting domain:', error);
    }
  });
}

// Remove a website if its lock timer has expired
function removeWebsite(website) {
  chrome.storage.sync.get(['unlockTimes', 'unlockPasswordHash'], (result) => {
    const unlockTimes = result.unlockTimes || {};

    if (unlockTimes[website] && Date.now() < unlockTimes[website]) {
      return;
    }

    if (!result.unlockPasswordHash) {
      confirmRemoveWebsite(website);
      return;
    }

    showPasswordDialog({
      title: 'Enter Password',
      description: `Enter your password to unblock ${website}.`,
      onSubmit: async (enteredPassword) => {
        const enteredHash = await hashPassword(enteredPassword);
        if (enteredHash === result.unlockPasswordHash) {
          closePasswordDialog();
          confirmRemoveWebsite(website);
        } else {
          passwordError.textContent = 'Incorrect password';
          passwordError.style.display = 'block';
          passwordInput.value = '';
          passwordInput.focus();
        }
      }
    });
  });
}

function confirmRemoveWebsite(website) {
  chrome.storage.sync.get(['blockedSites', 'unlockTimes'], (result) => {
    const blockedSites = (result.blockedSites || []).filter((site) => site !== website);
    const unlockTimes = result.unlockTimes || {};
    delete unlockTimes[website];

    chrome.storage.sync.set({ blockedSites, unlockTimes }, () => {
      loadBlockedSites();
    });
  });
}

// Render blocked sites list
function loadBlockedSites() {
  chrome.storage.sync.get(['blockedSites', 'unlockTimes'], (result) => {
    const blockedSites = result.blockedSites || [];
    const unlockTimes = result.unlockTimes || {};
    const now = Date.now();

    blockedSitesDiv.innerHTML = '';

    if (blockedSites.length === 0) {
      emptyMessage.style.display = 'block';
      return;
    }

    emptyMessage.style.display = 'none';

    blockedSites.forEach((site) => {
      const siteItem = document.createElement('div');
      siteItem.className = 'site-item';

      const siteText = document.createElement('span');
      siteText.textContent = site;

      const rightSection = document.createElement('div');
      rightSection.className = 'right-section';

      const isLocked = Boolean(unlockTimes[site] && now < unlockTimes[site]);

      if (isLocked) {
        const timeText = document.createElement('span');
        timeText.className = 'time-remaining';
        timeText.textContent = formatRemaining(unlockTimes[site] - now);
        rightSection.appendChild(timeText);
      }

      const removeBtn = document.createElement('button');
      removeBtn.className = 'remove-btn';

      if (isLocked) {
        removeBtn.textContent = '🔒';
        removeBtn.classList.add('locked');
        removeBtn.title = `Locked (${formatRemaining(unlockTimes[site] - now)} remaining)`;
        removeBtn.disabled = true;
      } else {
        removeBtn.textContent = '🔓';
        removeBtn.classList.add('unlocked');
        removeBtn.title = 'Click to remove';
        removeBtn.addEventListener('click', () => removeWebsite(site));
      }

      rightSection.appendChild(removeBtn);
      siteItem.appendChild(siteText);
      siteItem.appendChild(rightSection);
      blockedSitesDiv.appendChild(siteItem);
    });
  });
}

function showTimeLockDialog(website, tabId = null) {
  activeLockTarget = { website, tabId };
  hoursInput.value = 1;
  minutesInput.value = 0;
  timeLockDialog.style.display = 'flex';
  hoursInput.focus();
}

function closeTimeLockDialog() {
  activeLockTarget = null;
  timeLockDialog.style.display = 'none';
}

function confirmTimeLock() {
  if (!activeLockTarget) return;

  const hours = Math.max(0, parseInt(hoursInput.value, 10) || 0);
  const minutes = Math.max(0, parseInt(minutesInput.value, 10) || 0);

  if (hours === 0 && minutes === 0) {
    showInputError('Please set a lock duration of at least 1 minute.');
    closeTimeLockDialog();
    return;
  }

  const { website, tabId } = activeLockTarget;
  const lockDurationMs = (hours * 60 * 60 * 1000) + (minutes * 60 * 1000);
  const unlockTime = Date.now() + lockDurationMs;

  chrome.storage.sync.get(['blockedSites', 'unlockTimes', 'unlockPasswordHash'], (result) => {
    const saveSite = () => {
      const blockedSites = result.blockedSites || [];
      const unlockTimes = result.unlockTimes || {};

      if (!blockedSites.includes(website)) {
        blockedSites.push(website);
      }
      unlockTimes[website] = unlockTime;

      chrome.storage.sync.set({ blockedSites, unlockTimes }, () => {
        websiteInput.value = '';
        clearInputError();
        loadBlockedSites();
        closeTimeLockDialog();

        if (tabId) {
          setTimeout(() => {
            chrome.tabs.reload(tabId);
          }, 300);
        }
      });
    };

    if (!result.unlockPasswordHash) {
      closeTimeLockDialog();
      showPasswordDialog({
        title: 'Set Unlock Password',
        description: 'Choose a password required to remove sites after their timer ends (optional — click Cancel to skip).',
        onSubmit: async (newPassword) => {
          if (!newPassword.trim()) {
            passwordError.textContent = 'Please enter a password or click Cancel.';
            passwordError.style.display = 'block';
            passwordInput.focus();
            return;
          }
          const unlockPasswordHash = await hashPassword(newPassword);
          chrome.storage.sync.set({ unlockPasswordHash }, () => {
            activePasswordCancelHandler = null;
            closePasswordDialog();
            saveSite();
          });
        },
        onCancel: () => {
          saveSite();
        }
      });
      return;
    }

    saveSite();
  });
}

function showPasswordDialog({ title, description, onSubmit, onCancel = null }) {
  passwordDialogTitle.textContent = title;
  passwordDialogDesc.textContent = description;
  passwordInput.value = '';
  passwordError.style.display = 'none';
  activePasswordHandler = onSubmit;
  activePasswordCancelHandler = onCancel;
  passwordDialog.style.display = 'flex';
  setTimeout(() => passwordInput.focus(), 50);
}

function closePasswordDialog() {
  const onCancel = activePasswordCancelHandler;
  activePasswordHandler = null;
  activePasswordCancelHandler = null;
  passwordDialog.style.display = 'none';
  if (onCancel) {
    onCancel();
  }
}
