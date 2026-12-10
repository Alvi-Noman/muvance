import { ACCOUNTS_URL } from '../lib/config';
import { isWeb } from '../lib/url';
import { account, isUnlocked } from './account';

/**
 * Browsing needs a Muvance sign-in. While signed out, Chrome itself sends every page to the
 * sign-in page (the rule survives restarts, so it holds before this script even runs). Only the
 * accounts site stays open, to set or reset a password.
 */

const RULE_ID = 1;
const accounts = new URL(ACCOUNTS_URL);
const signInFor = (url: string) => `${chrome.runtime.getURL('signin.html')}#next=${url}`;

export async function applyGate(): Promise<void> {
  const open = isUnlocked(await account());
  const rule: chrome.declarativeNetRequest.Rule = {
    id: RULE_ID,
    priority: 1,
    action: {
      type: 'redirect' as chrome.declarativeNetRequest.RuleActionType,
      redirect: { regexSubstitution: signInFor('\\0') },
    },
    condition: {
      regexFilter: '^https?://.*',
      excludedRequestDomains: [accounts.hostname],
      resourceTypes: ['main_frame' as chrome.declarativeNetRequest.ResourceType],
    },
  };
  await chrome.declarativeNetRequest.updateDynamicRules({
    removeRuleIds: [RULE_ID],
    addRules: open ? [] : [rule],
  });
  if (!open) await Promise.all((await chrome.tabs.query({})).map(block));
}

/** Pages already open, or served from a site's own offline cache, don't pass the rule above. */
export async function guardTab(tab: chrome.tabs.Tab): Promise<void> {
  if (!isUnlocked(await account())) await block(tab);
}

async function block(tab: chrome.tabs.Tab): Promise<void> {
  const url = tab.pendingUrl || tab.url;
  if (!tab.id || !isWeb(url) || new URL(url).origin === accounts.origin) return;
  await chrome.tabs.update(tab.id, { url: signInFor(url) }).catch(() => {});
}
