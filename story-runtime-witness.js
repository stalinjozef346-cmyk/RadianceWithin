// Positive evidence for sending a fact or applying a tracker change is narrower
// than the schema for merely reviewing an explicitly requested observation.
const framing = /\b(?:ooc|out.of.character|hypothetic\w*|example\w*|tutorial\w*|imagin\w*|dream\w*|suppos\w*|pretend\w*|photo\w*|picture\w*|paint\w*|mural\w*|image\w*|video\w*|screen\w*|drawing\w*|illustrat\w*|recording\w*|page\w*|book\w*|document\w*|caption\w*|depict\w*|quote\w*|rumou?r\w*|recollect\w*|recall\w*|flashback\w*|remember\w*|apparently|perhaps|suspect\w*|if|might|may|would|could|unless|secret\w*|private\w*)\b/i;
const markup = /[<>{}\[\]\u0060"“”«»]|(?:^|\s)['‘]|['’](?:\s|$)|^\s*>|~{3}/m;
export function explicitFrame(text) {
  return typeof text!=='string'||text.length>100000||framing.test(text)||markup.test(text)
    || /\b(?:belie\w*|assum\w*|think\w*|thought\w*|guess\w*|vision\w*|hallucina\w*|memory|memories)\b/i.test(text);
}
export function directSentence(prose,quote) {
  if(explicitFrame(prose)||explicitFrame(quote))return false;
  const sentence=prose.trim().replace(/^\*([^*]+)\*$/u,'$1');
  return sentence===quote;
}
export function groupSource(context,message,matchRecipient=false) {
  if(context.groupId==null)return true;
  const avatar=message?.original_avatar;
  const group=context.groups?.find(g=>String(g.id)===String(context.groupId));
  if(typeof avatar!=='string'||!avatar||!Array.isArray(group?.members)||!group.members.includes(avatar)
    || context.characters?.filter(c=>c?.avatar===avatar).length!==1)return false;
  return !matchRecipient||context.characters?.[context.characterId]?.avatar===avatar;
}
