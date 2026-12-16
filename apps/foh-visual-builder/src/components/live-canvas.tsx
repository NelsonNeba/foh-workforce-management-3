import { useEffect, useRef, useState } from 'react';
import { Monitor, RotateCw, Smartphone, Tablet } from 'lucide-react';
import { cn } from '@project/components/lib/utils';
import { NAV_IDS, editableElements, type VisualLayout, type VisualScreen, type VisualSettings } from '../lib/visual-design';
const WIDTH:Record<VisualSettings['width'],number>={compact:896,standard:1280,wide:1280};

import type { PageContent,ElementSelection } from '../lib/page-content';
import { DEFAULT_GLOBAL_SETTINGS,type GlobalSettings } from '../lib/global-settings';
const APP_ORIGIN = 'https://emg2lpskct.zite.so';
export const SCREEN_ROUTES: Record<VisualScreen, string> = {
  'day-board':'/daily',schedule:'/schedule','weekly-roster':'/weekly','auto-schedule':'/auto-schedule',
  'absence-log':'/sick','leave-plan':'/leave-plan','ph-ledger':'/ph',timesheet:'/timesheet',onboarding:'/onboarding',
  appraisals:'/appraisals',insights:'/analytics',setup:'/setup','my-shifts':'/me',navigation:'/schedule',
};
const DEVICES = {phone:375,tablet:768,desktop:1280} as const;
export type Selection = { screen: VisualScreen; id: string; kind: 'element' | 'navigation' | 'inner'; label?: string; tag?: string; selection?:ElementSelection };

type Props = { screen:VisualScreen; layout:VisualLayout; selected:string; pageContent:PageContent; globalSettings:GlobalSettings; dirty:boolean; title:string; onSelect:(selection:Selection)=>void };
export function LiveCanvas({ screen, layout, selected, pageContent, globalSettings, dirty, title, onSelect }: Props) {
  const [device,setDevice]=useState<keyof typeof DEVICES>('phone');
  const [editMode,setEditMode]=useState(true);
  const [status,setStatus]=useState<'connecting'|'ready'|'waiting'>('connecting');
  const [revision,setRevision]=useState(0);
  const [session]=useState(()=>crypto.randomUUID());
  const frame=useRef<HTMLIFrameElement>(null);
  const lastPage=useRef<VisualScreen>('day-board');
  if(screen!=='navigation')lastPage.current=screen;
  // Selecting navigation keeps the currently displayed page and scroll position.
  const previewScreen=screen==='navigation'?lastPage.current:screen;
  const src=APP_ORIGIN+SCREEN_ROUTES[previewScreen]+'?visualBuilderCanvas=1&canvasRevision='+revision;
  const current=useRef({screen,layout,selected,pageContent,globalSettings,editMode,onSelect});
  current.current={screen,layout,selected,pageContent,globalSettings,editMode,onSelect};
  const sendDraft=()=>{
    const value=current.current;
    frame.current?.contentWindow?.postMessage({type:'foh-canvas-draft',session,screen:value.screen,layout:value.layout,selected:value.selected,editMode:value.editMode,pageContent:value.pageContent,globalSettings:value.globalSettings},APP_ORIGIN);
  };
  const hello=()=>frame.current?.contentWindow?.postMessage({type:'foh-canvas-hello',session},APP_ORIGIN);

  useEffect(()=>{
    const receive=(event:MessageEvent)=>{
      if(event.source!==frame.current?.contentWindow||event.origin!==APP_ORIGIN)return;
      const message=event.data;
      if(!message||message.session!==session)return;
      if(message.type==='foh-canvas-ready'){
        setStatus('ready');
        sendDraft();
      }else if(message.type==='foh-canvas-select'){
        if(message.kind==='navigation'&&(NAV_IDS as readonly string[]).includes(message.id)) current.current.onSelect({screen:'navigation',id:message.id,kind:'navigation'});
        else if(message.kind==='element'&&message.screen===previewScreen&&editableElements(previewScreen).includes(message.id)) current.current.onSelect({screen:previewScreen,id:message.id,kind:'element'});
        else if(message.kind==='inner'&&message.screen===previewScreen&&message.selection&&typeof message.selection.id==='string'&&Array.isArray(message.selection.parents)) current.current.onSelect({screen:previewScreen,id:message.selection.id,kind:'inner',selection:message.selection});
      }
    };
    window.addEventListener('message',receive);
    return()=>window.removeEventListener('message',receive);
  },[session,previewScreen]);

  useEffect(()=>{
    setStatus('connecting');
    let attempts=0;
    hello();
    const timer=window.setInterval(()=>{hello();if(++attempts>=20){setStatus(value=>value==='ready'?value:'waiting');window.clearInterval(timer);}},1000);
    return()=>window.clearInterval(timer);
  },[src]);
  useEffect(()=>{if(status==='ready')sendDraft();},[screen,layout,selected,pageContent,globalSettings,editMode,status]);

  return <section className="order-1 min-w-0 rounded-2xl border bg-[#e9edf2] p-3 md:p-5 xl:order-2">
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
      <div><div className="text-sm font-semibold">Live app canvas</div><div className="text-[11px] text-slate-500">D3 FOH / {title}</div></div>
      <div className="flex flex-wrap items-center gap-2">
        <span role="status" className={cn('rounded-full border px-2 py-1 text-[10px] font-semibold',status==='ready'?'border-emerald-200 bg-emerald-50 text-emerald-700':'border-amber-200 bg-amber-50 text-amber-700')}>{status==='ready'?'● Live canvas connected':status==='waiting'?'Waiting for app sign-in':'Connecting to app…'}</span>
        <div className="flex rounded-full border bg-white p-1">{([true,false] as const).map(value=><button key={String(value)} onClick={()=>setEditMode(value)} aria-pressed={editMode===value} className={cn('rounded-full px-3 py-1.5 text-xs',editMode===value?'bg-blue-600 text-white':'text-slate-600')}>{value?'Edit':'Browse'}</button>)}</div>
        <div className="flex rounded-full border bg-white p-1">{(Object.keys(DEVICES) as (keyof typeof DEVICES)[]).map(d=>{const Icon=d==='phone'?Smartphone:d==='tablet'?Tablet:Monitor;return <button key={d} onClick={()=>setDevice(d)} title={d} aria-label={d+' viewport'} aria-pressed={device===d} className={cn('grid h-8 w-9 place-items-center rounded-full',device===d?'bg-slate-950 text-white':'text-slate-500')}><Icon className="h-4 w-4"/></button>;})}</div>
        <button aria-label="Refresh live canvas" title="Refresh live canvas" onClick={()=>setRevision(x=>x+1)} className="rounded-full border bg-white p-2"><RotateCw className="h-4 w-4"/></button>
      </div>
    </div>
    <div className="overflow-auto rounded-xl border border-slate-300 bg-[#dce2e8] p-3 md:p-5">
      <div className="mx-auto overflow-hidden border border-slate-400 bg-white shadow-2xl" style={{width:Math.min(DEVICES[device],WIDTH[layout.settings.width]),height:760,borderRadius:device==='phone'?28:12,background:globalSettings.pageBackground}}>
        <iframe ref={frame} title="D3 FOH live canvas" src={src} onLoad={hello} referrerPolicy="strict-origin-when-cross-origin" className="block h-full w-full border-0 bg-white"/>
      </div>
    </div>
    <div className="mt-3 flex flex-wrap justify-between gap-2 text-[11px] text-slate-600"><span>{DEVICES[device]}px · {editMode?'Click an element to edit its appearance':'Browse the app normally'}</span><span>{dirty?'Unsaved design · visible only in this canvas':'Saved design'}</span></div>
    <p className="mt-2 text-xs text-slate-500">Changes appear as you edit. Content changes autosave. Save layout and navigation changes when ready. {status!=='ready'&&<>Sign in inside the canvas, or <a href={APP_ORIGIN+SCREEN_ROUTES[previewScreen]} target="_blank" rel="noreferrer" className="underline">open D3 FOH to sign in</a> and refresh the canvas.</>}</p>
    {editMode&&<p className="mt-2 text-[11px] text-slate-500">Click any heading, paragraph, button, image, card, or section to edit that exact item. Use Browse for app actions.</p>}
  </section>;
}
