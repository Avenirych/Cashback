import React, {useEffect, useLayoutEffect, useRef, useState} from 'react';
import {forumAvatarUrl, validateForumAvatar} from '../forum';
import messages from '../content/profileEditing.json';

/** Test injection only. Normal application operation has no mutation transport. */
export interface SyntheticProfileProvider {
  kind: 'synthetic';
  saveName: (userId: number, name: string, signal: AbortSignal) => Promise<{id: number; name: string}>;
  saveAvatar?: (userId: number, file: File, signal: AbortSignal) => Promise<{user_id: number; avatar_url: string}>;
}
interface Props {
  userId: number; token: string | null; name: string; avatar?: string | null; lang: string;
  provider?: SyntheticProfileProvider;
  onNameSaved?: (name: string) => void;
}
export function profileEditingText(lang: string) {
  return messages[lang.toLowerCase() as keyof typeof messages] || messages.en;
}

export default function ProfileEditor(props: Props) {
  const lease = useRef({id: props.userId, token: props.token, provider: props.provider, generation: 0});
  if (lease.current.id !== props.userId || lease.current.token !== props.token || lease.current.provider !== props.provider) {
    lease.current = {id: props.userId, token: props.token, provider: props.provider, generation: lease.current.generation + 1};
  }
  const current = lease.current;
  return <SessionEditor key={current.generation} {...props} isCurrent={() => lease.current === current}/>;
}

function SessionEditor({userId, token, name, avatar, lang, provider, onNameSaved, isCurrent}: Props & {isCurrent: () => boolean}) {
  const t = profileEditingText(lang);
  const [saved, setSaved] = useState(name || '');
  const [draft, setDraft] = useState(saved);
  const [editing, setEditing] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<{file: File; url: string} | null>(null);
  const [savedAvatar, setSavedAvatar] = useState(avatar);
  const [pending, setPending] = useState<'name' | 'avatar' | null>(null);
  const [nameState, setNameState] = useState<'saved' | 'failure' | 'invalidName' | null>(null);
  const [avatarState, setAvatarState] = useState<'saved' | 'failure' | 'invalidAvatar' | 'previewFailure' | null>(null);
  const job = useRef<AbortController | null>(null);
  const deadline = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const mounted = useRef(true);
  const restoreNameFocus = useRef(false), restoreAvatarFocus = useRef(false);
  const nameInput = useRef<HTMLInputElement>(null), editButton = useRef<HTMLButtonElement>(null), imageInput = useRef<HTMLInputElement>(null);
  const usable = !!token && Number.isSafeInteger(userId) && userId > 0 && provider?.kind === 'synthetic';
  const dirty = (editing && draft !== saved) || !!file;
  useLayoutEffect(() => { mounted.current = true; return () => { mounted.current = false; job.current?.abort(); job.current = null; clearTimeout(deadline.current); }; }, []);
  useEffect(() => { setSaved(name || ''); }, [name]);
  useEffect(() => { if (!editing) setDraft(saved); }, [editing, saved]);
  useEffect(() => { setSavedAvatar(avatar); }, [avatar]);
  useLayoutEffect(() => {
    if (editing) nameInput.current?.focus();
    else if (restoreNameFocus.current) { restoreNameFocus.current = false; editButton.current?.focus(); }
  }, [editing]);
  useLayoutEffect(() => {
    if (!pending && restoreAvatarFocus.current) { restoreAvatarFocus.current = false; imageInput.current?.focus(); }
  }, [pending, file]);
  useEffect(() => {
    if (!file) return;
    let url: string;
    try { url = URL.createObjectURL(file); setPreview({file, url}); }
    catch { setFile(null); setAvatarState('previewFailure'); return; }
    return () => URL.revokeObjectURL(url);
  }, [file]);
  useEffect(() => {
    if (!dirty && !pending) return;
    const unload = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    const leave = (event: MouseEvent) => {
      const anchor = event.target instanceof Element ? event.target.closest('a[href]') : null;
      if (!(anchor instanceof HTMLAnchorElement) || event.defaultPrevented) return;
      const url = new URL(anchor.href);
      if (url.origin !== window.location.origin || (anchor.target && anchor.target !== '_self') || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      if (url.origin === window.location.origin && url.pathname === window.location.pathname && url.search === window.location.search) return;
      if (!window.confirm(t.discard)) { event.preventDefault(); event.stopPropagation(); }
    };
    window.addEventListener('beforeunload', unload); document.addEventListener('click', leave, true);
    return () => { window.removeEventListener('beforeunload', unload); document.removeEventListener('click', leave, true); };
  }, [dirty, pending, t.discard]);
  const live = (controller: AbortController) => mounted.current && isCurrent() && !controller.signal.aborted && job.current === controller;
  const begin = (kind: 'name' | 'avatar') => {
    const controller = new AbortController(); job.current = controller; setPending(kind);
    // Same 10-second request ceiling as the existing frontend backendFetch.
    deadline.current = setTimeout(() => {
      if (!live(controller)) return;
      controller.abort(); job.current = null; setPending(null);
      if (kind === 'name') setNameState('failure'); else setAvatarState('failure');
    }, 10000);
    return controller;
  };
  const cancel = (kind: 'name' | 'avatar') => {
    if (pending === kind) { job.current?.abort(); job.current = null; clearTimeout(deadline.current); setPending(null); }
    if (kind === 'name') { restoreNameFocus.current = true; setDraft(saved); setEditing(false); setNameState(null); }
    else { restoreAvatarFocus.current = true; setFile(null); setAvatarState(null); }
  };
  const submitName = async (event: React.FormEvent) => {
    event.preventDefault();
    if (job.current || !isCurrent()) return;
    const value = draft.trim();
    if (value.length < 2 || value.length > 100) { setNameState('invalidName'); nameInput.current?.focus(); return; }
    if (!usable || !provider || value === saved) return;
    const controller = begin('name'); setNameState(null);
    try {
      const result = await provider.saveName(userId, value, controller.signal);
      if (!live(controller)) return;
      if (result?.id !== userId || result.name !== value) throw new Error('UNCONFIRMED_PROFILE');
      restoreNameFocus.current = true;
      setSaved(result.name); setDraft(result.name); setEditing(false); setNameState('saved'); onNameSaved?.(result.name);
    } catch { if (live(controller)) setNameState('failure'); }
    finally { if (live(controller)) { clearTimeout(deadline.current); job.current = null; setPending(null); } }
  };
  const submitAvatar = async (event: React.FormEvent) => {
    event.preventDefault();
    if (job.current || !isCurrent() || !usable || !provider?.saveAvatar || !file) return;
    if (!validateForumAvatar(file)) { setAvatarState('invalidAvatar'); return; }
    const controller = begin('avatar'); setAvatarState(null);
    try {
      const result = await provider.saveAvatar(userId, file, controller.signal);
      if (!live(controller)) return;
      const owned = new RegExp('^/avatars/' + userId + '-[0-9]+\\.(jpg|png|webp)$');
      if (result?.user_id !== userId || typeof result.avatar_url !== 'string' || !owned.test(result.avatar_url) || !forumAvatarUrl(result.avatar_url)) throw new Error('UNCONFIRMED_AVATAR');
      restoreAvatarFocus.current = true;
      setSavedAvatar(result.avatar_url); setFile(null); setAvatarState('saved');
    } catch { if (live(controller)) setAvatarState('failure'); }
    finally { if (live(controller)) { clearTimeout(deadline.current); job.current = null; setPending(null); } }
  };
  const currentAvatar = forumAvatarUrl(savedAvatar);
  return <div className="profile-editor">
    <h3>{t.title}</h3><p>{t.readonly}</p>
    <p><strong>{t.displayName}</strong>: <span>{saved}</span></p>
    <p>{usable ? t.synthetic : t.unavailable}</p>
    {dirty && <p role="status">{t.unsaved}</p>}
    {!editing ? <button ref={editButton} type="button" disabled={!!pending} onClick={() => {setDraft(saved); setNameState(null); setEditing(true);}}>{t.edit}</button> :
      <form onSubmit={submitName} noValidate aria-label={t.title} aria-busy={pending === 'name'}>
        <label htmlFor="profile-display-name">{t.displayName}</label>
        <input ref={nameInput} id="profile-display-name" name="name" autoComplete="name" value={draft} disabled={!!pending}
          aria-invalid={nameState === 'invalidName'} aria-describedby={nameState === 'invalidName' ? 'profile-name-validation' : undefined}
          onChange={event => {setDraft(event.target.value); setNameState(null);}}/>
        {nameState === 'invalidName' && <p id="profile-name-validation" role="alert">{t.invalidName}</p>}
        <div className="profile-editor-actions"><button type="submit" disabled={!usable || !!pending || draft.trim() === saved}>{pending === 'name' ? t.pending : t.save}</button>
          <button type="button" onClick={() => cancel('name')}>{t.cancel}</button></div>
      </form>}
    {nameState === 'failure' && <p role="alert">{t.failure}</p>}{nameState === 'saved' && <p role="status">{t.saved}</p>}
    <form onSubmit={submitAvatar} aria-label={t.avatar} aria-busy={pending === 'avatar'}>
      <h3>{t.avatar}</h3>
      {currentAvatar ? <img className="profile-avatar" src={currentAvatar} alt={t.currentAvatar}/> : <p>{t.noAvatar}</p>}
      <label htmlFor="profile-avatar-file">{t.choose}</label>
      <input ref={imageInput} id="profile-avatar-file" type="file" accept="image/jpeg,image/png,image/webp" disabled={!!pending} aria-describedby="profile-avatar-rules" onChange={event => {
        const selected = event.target.files?.[0]; event.target.value = ''; setAvatarState(null);
        if (selected && !validateForumAvatar(selected)) { setFile(null); setAvatarState('invalidAvatar'); }
        else setFile(selected || null);
      }}/>
      <p id="profile-avatar-rules">{t.avatarRules}</p>
      {file && preview?.file === file && <div><img className="profile-avatar" src={preview.url} alt={t.preview}/><p>{t.preview}</p></div>}
      {(!usable || !provider?.saveAvatar) && <p>{t.avatarUnavailable}</p>}
      {avatarState && <p role={avatarState === 'saved' ? 'status' : 'alert'}>{t[avatarState]}</p>}
      <div className="profile-editor-actions"><button type="submit" disabled={!usable || !provider?.saveAvatar || !file || !!pending}>{pending === 'avatar' ? t.pending : t.saveAvatar}</button>
        <button type="button" disabled={!file && pending !== 'avatar'} onClick={() => cancel('avatar')}>{t.cancelAvatar}</button></div>
    </form>
  </div>;
}
