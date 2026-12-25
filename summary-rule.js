// Keeps our hidden tracker notes out of the summaries Summaryception writes.
//
// Summaryception reads the saved chat itself, so history-filter.js cannot reach what it
// reads, and on a connection of its own its requests are not seen here either. But it runs
// the "Alter Outgoing Prompt" scripts of SillyTavern's Regex extension over every message
// first. So the notes go through one such script, which stands in the Regex list under
// RULE_NAME, for the person to see and to switch. The saved chat stays as it is, and the
// trackers read that.
//
// SillyTavern runs the script on story requests too. It takes out no more there than
// history-filter.js does, and it rests while another preset is in use, which may want its
// own notes. minDepth 0 leaves the message a Continue goes on from alone.
import { ALL_HIDDEN_TAGS, HIDDEN_BLOCK_TAGS, RECORD_TAGS } from './ui/reply-blocks.js';

export const RULE_ID = 'radiance-within-summaries', RULE_NAME = 'Radiance Within: keep tracker notes out of summaries';
const AI_OUTPUT = 2;
const block = (tags, group) => `<(${tags.join('|')})>(?:(?!<\\/\\${group}>)[\\s\\S])*<\\/\\${group}>`;

// The script's pattern, as SillyTavern's Regex extension writes one. extraTags: the chat's
// custom blocks. A comment that holds nothing but our blocks goes whole. Elsewhere a block
// goes when it stands in a comment or in the final <Blocks>; one in the open only at the end
// of the reply, and never World_State there, because a character card draws panels like that.
export function rulePattern(extraTags = []) {
  const known = new Set([...ALL_HIDDEN_TAGS, ...RECORD_TAGS].map(tag => tag.toLowerCase()));
  const extra = [...new Set(extraTags)].filter(tag => typeof tag === 'string' && /^[A-Za-z]\w{0,60}$/.test(tag) && !known.has(tag.toLowerCase()));
  const hidden = [...ALL_HIDDEN_TAGS, ...RECORD_TAGS, ...extra];
  const inComment = '(?:(?!<!--)[\\s\\S])*?-->', inEnvelope = '(?:(?!<Blocks>)[\\s\\S])*?<\\/Blocks>\\s*$', atEnd = '(?:<Blocks>(?:(?!<Blocks>)[\\s\\S])*<\\/Blocks>\\s*)?$';
  // A run of blocks is taken as one piece, (?=(run))\1, so a reply full of them cannot stall the page.
  return `/\\s{0,9}<!--\\s*(?:${block(hidden, 1)}\\s*)+-->|(?=((?:${block(hidden, 3)}\\s*)+))\\2(?=${inComment}|${inEnvelope})|(?=((?:${block(HIDDEN_BLOCK_TAGS, 5)}\\s*)+))\\4(?=${atEnd})/gi`;
}

// getContext; isActive: a Radiance Within preset is in use; extraTags: the chat's custom
// blocks; isLoaded: Summaryception runs on this page.
export function attachSummaryRule({ getContext, isActive, extraTags = () => [], isLoaded }) {
  const settings = () => getContext()?.extensionSettings;
  const loaded = () => { try { return Boolean(settings()?.summaryception) && isLoaded() === true; } catch { return false; } };
  const find = () => { const rules = settings()?.regex; return Array.isArray(rules) ? rules.find(rule => rule?.id === RULE_ID) : undefined; };
  // Kept for the whole account. off: the person's choice. paused: the rule is switched off
  // by us. listed: it had a row in the Regex list, so when it is gone, the person deleted it.
  const saved = () => settings()?.radianceWithin?.summaries ?? {};
  const keep = next => {
    const all = settings(), entries = Object.entries(next).filter(([, value]) => value === true);
    if (entries.length) (all.radianceWithin ??= {}).summaries = Object.fromEntries(entries); else delete all.radianceWithin?.summaries;
  };
  // The rule's own switch and bin in the Regex list are the same choice as ours.
  function choice() {
    const { off, paused, listed } = saved(), rule = find();
    if (!rule) return !(off || listed);
    return paused && rule.disabled ? !off : !rule.disabled;
  }
  function apply(on) {
    const all = settings();
    if (!all) return false;
    const before = JSON.stringify([all.radianceWithin?.summaries, find()]);
    const works = loaded() && isActive() === true;
    let rule = find();
    if (!rule && on && works) {
      if (!Array.isArray(all.regex)) all.regex = [];
      rule = { id: RULE_ID, scriptName: RULE_NAME, findRegex: '', replaceString: '', trimStrings: [], placement: [AI_OUTPUT], disabled: false, markdownOnly: false, promptOnly: true, runOnEdit: false, substituteRegex: 0, minDepth: 0, maxDepth: null };
      all.regex.push(rule);
    }
    // It is never taken out of the list again: the rows of the list go by their place, and
    // the next click on one would land on the wrong script.
    if (rule) {
      rule.disabled = !(on && works);
      let tags = []; try { tags = extraTags() ?? []; } catch { /* The usual blocks still go. */ }
      if (works) rule.findRegex = rulePattern(tags);
    }
    keep({ off: !on, paused: Boolean(rule) && on && !works, listed: Boolean(rule) && (saved().listed === true || Boolean(globalThis.document?.getElementById?.(RULE_ID))) });
    if (JSON.stringify([all.radianceWithin?.summaries, find()]) !== before) getContext().saveSettingsDebounced?.();
    return true;
  }
  return {
    refresh: () => { try { apply(choice()); } catch { /* Tried again with the next chat. */ } },
    // null without Summaryception. why: what keeps the rule from working, or ''.
    read() {
      if (!loaded()) return null;
      const { disabledExtensions, summaryception } = settings();
      const why = Array.isArray(disabledExtensions) && disabledExtensions.includes('regex') ? 'regex'
        : summaryception.applyRegexToPassage === undefined ? 'old' : summaryception.applyRegexToPassage === false ? 'option' : isActive() === true ? '' : 'preset';
      return { on: choice(), why };
    },
    set: on => apply(on === true),
    // Radiance Within is being switched off or removed: its rule rests too.
    leave() { const rule = find(); if (!rule || rule.disabled) return; rule.disabled = true; keep({ ...saved(), paused: true }); getContext().saveSettingsDebounced?.(); },
  };
}
