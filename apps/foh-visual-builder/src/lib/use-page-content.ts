import { useEffect,useMemo,useRef,useState,type Dispatch,type SetStateAction } from 'react';
import { useQuery,useQueryClient } from '@tanstack/react-query';
import { getPageContent,savePageBlock } from './page-blocks.functions';
import { emptyBlock,type PageContent,type BlockContent } from './page-content';
import type { VisualScreen } from './visual-design';
type Job={screen:VisualScreen;blockId:string;content:BlockContent;revision:number};
export type Drafts=Partial<Record<VisualScreen,PageContent>>;
export function usePageContent(screen:VisualScreen,drafts:Drafts,setDrafts:Dispatch<SetStateAction<Drafts>>){
  const qc=useQueryClient();
  const query=useQuery({queryKey:['page-content',screen],queryFn:()=>getPageContent({data:{screen}}),staleTime:30000,refetchOnWindowFocus:false});
  const [states,setStates]=useState<Record<string,string>>({});
  const jobs=useRef(new Map<string,Job>()),timers=useRef(new Map<string,ReturnType<typeof setTimeout>>()),chain=useRef(Promise.resolve()),counter=useRef(0);
  const flush=useRef((key:string)=>{});
  flush.current=key=>{
    const job=jobs.current.get(key);if(!job)return;
    const timer=timers.current.get(key);if(timer)clearTimeout(timer);timers.current.delete(key);
    chain.current=chain.current.catch(()=>{}).then(async()=>{
      setStates(v=>({...v,[key]:'Saving…'}));
      try{
        await savePageBlock({data:job});
        qc.setQueryData<PageContent>(['page-content',job.screen],old=>({...old,[job.blockId]:job.content}));
        if(jobs.current.get(key)?.revision===job.revision){jobs.current.delete(key);setStates(v=>({...v,[key]:'Saved'}));}
      }catch(error){
        if(jobs.current.get(key)?.revision===job.revision)setStates(v=>({...v,[key]:error instanceof Error?'Save failed: '+error.message:'Save failed'}));
      }
    });
  };
  const content=useMemo(()=>({...query.data,...drafts[screen]}),[query.data,drafts,screen]);
  const update=(blockId:string,fn:(block:BlockContent)=>BlockContent)=>{
    const current=jobs.current.get(screen+':'+blockId)?.content??drafts[screen]?.[blockId]??query.data?.[blockId]??emptyBlock();
    const next=fn(structuredClone(current));
    setDrafts(v=>({...v,[screen]:{...v[screen],[blockId]:next}}));
    const key=screen+':'+blockId,job={screen,blockId,content:next,revision:++counter.current};
    jobs.current.set(key,job);setStates(v=>({...v,[key]:'Unsaved changes'}));
    const timer=timers.current.get(key);if(timer)clearTimeout(timer);
    timers.current.set(key,setTimeout(()=>flush.current(key),500));
  };
  const restore=(next:Drafts)=>{
    for(const timer of timers.current.values())clearTimeout(timer);
    timers.current.clear();jobs.current.clear();
    setDrafts(structuredClone(next));setStates({});
  };
  useEffect(()=>{
    const warn=(event:BeforeUnloadEvent)=>{if(jobs.current.size){event.preventDefault();event.returnValue='';}};
    const background=()=>{if(document.visibilityState==='hidden')for(const key of timers.current.keys())flush.current(key);};
    const dispose=()=>{window.removeEventListener('beforeunload',warn);document.removeEventListener('visibilitychange',background);for(const key of timers.current.keys())flush.current(key);};
    window.addEventListener('beforeunload',warn);document.addEventListener('visibilitychange',background);window.addEventListener('pagehide',dispose,{once:true});
    return()=>{window.removeEventListener('beforeunload',warn);document.removeEventListener('visibilitychange',background);window.removeEventListener('pagehide',dispose);for(const key of timers.current.keys())flush.current(key);};
  },[]);
  return {content,update,query,drafts,restore,status:(blockId:string)=>states[screen+':'+blockId]??'Saved',retry:(blockId:string)=>flush.current(screen+':'+blockId)};
}
