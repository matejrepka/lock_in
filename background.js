// Initialize extension on install
chrome.runtime.onInstalled.addListener(() => {
  console.log('Lock In extension installed');
  updateBlockingRules();
});

// Listen for storage changes
chrome.storage.onChanged.addListener((changes, namespace) => {
  if (namespace === 'sync' && changes.blockedSites) {
    updateBlockingRules();
  }
});

// Queue rule updates so concurrent calls never race on rule IDs
let isUpdating = false;
let pendingUpdate = false;

async function updateBlockingRules() {
  if (isUpdating) {
    pendingUpdate = true;
    return;
  }

  isUpdating = true;

  try {
    do {
      pendingUpdate = false;

      const result = await chrome.storage.sync.get(['blockedSites']);
      const blockedSites = result.blockedSites || [];

      const existingRules = await chrome.declarativeNetRequest.getDynamicRules();
      const removeRuleIds = existingRules.map((rule) => rule.id);

      const addRules = blockedSites.map((site, index) => ({
        id: index + 1,
        priority: 1,
        action: {
          type: 'redirect',
          redirect: {
            extensionPath: '/blocked.html'
          }
        },
        condition: {
          requestDomains: [site],
          resourceTypes: ['main_frame']
        }
      }));

      await chrome.declarativeNetRequest.updateDynamicRules({
        removeRuleIds,
        addRules
      });

      console.log(`Updated blocking rules for ${blockedSites.length} sites`);
    } while (pendingUpdate);
  } catch (error) {
    console.error('Error updating blocking rules:', error);
  } finally {
    isUpdating = false;
  }
}
