import { useCallback, useRef, useState } from 'react';
/** Snapshot-based undo/redo for the whole design state, capped at 60 steps. */
export function useHistoryState<T>(initial:T){
  const [state,setState]=useState<T>(initial);
  const past=useRef<T[]>([]),future=useRef<T[]>([]);
  const [,force]=useState(0);
  const set=useCallback((next:T|((prev:T)=>T))=>{
    setState(prev=>{
      const value=typeof next==='function'?(next as (p:T)=>T)(prev):next;
      if(JSON.stringify(value)===JSON.stringify(prev))return prev;
      past.current=[...past.current.slice(-59),prev];future.current=[];
      return value;
    });
    force(x=>x+1);
  },[]);
  const replace=useCallback((next:T|((prev:T)=>T))=>{
    setState(prev=>typeof next==='function'?(next as (p:T)=>T)(prev):next);
  },[]);
  const undo=useCallback(()=>{
    const previous=past.current.pop();
    if(previous===undefined)return;
    setState(current=>{future.current=[current,...future.current].slice(0,60);return previous;});
    force(x=>x+1);
  },[]);
  const redo=useCallback(()=>{
    const next=future.current.shift();
    if(next===undefined)return;
    setState(current=>{past.current=[...past.current,current].slice(-60);return next;});
    force(x=>x+1);
  },[]);
  return {state,set,replace,undo,redo,canUndo:past.current.length>0,canRedo:future.current.length>0};
}
