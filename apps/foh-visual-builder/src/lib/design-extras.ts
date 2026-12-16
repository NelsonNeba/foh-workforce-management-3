import { z } from 'zod';
const id=z.string().regex(/^[a-zA-Z0-9_-]{1,80}$/);
const hex=z.string().regex(/^#[0-9a-f]{6}$/i);
export const colorStyleSchema=z.object({id,name:z.string().max(60),color:hex});
export const textStyleSchema=z.object({id,name:z.string().max(60),fontSize:z.number().min(8).max(120),fontWeight:z.enum(['300','400','500','600','700','800','900']),color:hex});
export const componentSchema=z.object({id,name:z.string().max(60),kind:z.enum(['text','button','image','card']),style:z.record(z.string(),z.union([z.string(),z.number()]))});
export const commentSchema=z.object({id,screen:z.string().max(60),elementId:z.string().max(180),x:z.number().min(0).max(1),y:z.number().min(0).max(1),body:z.string().max(2000),author:z.string().max(120),createdAt:z.string().max(40),resolved:z.boolean()});
export const extrasSchema=z.object({version:z.literal(1),colorStyles:z.array(colorStyleSchema).max(200),textStyles:z.array(textStyleSchema).max(200),components:z.array(componentSchema).max(100),comments:z.array(commentSchema).max(500),hierarchy:z.record(z.string().regex(/^[a-zA-Z0-9_.:-]{1,180}$/),z.array(z.string().max(180)).max(8))});
export type DesignExtras=z.infer<typeof extrasSchema>;
export type ColorStyle=z.infer<typeof colorStyleSchema>;
export type TextStyle=z.infer<typeof textStyleSchema>;
export type DesignComponent=z.infer<typeof componentSchema>;
export type DesignComment=z.infer<typeof commentSchema>;
export const DEFAULT_EXTRAS:DesignExtras={version:1,colorStyles:[],textStyles:[],components:[],comments:[],hierarchy:{}};
export function parseExtras(raw?:string|null):DesignExtras{try{return extrasSchema.parse(raw?JSON.parse(raw):DEFAULT_EXTRAS)}catch{return structuredClone(DEFAULT_EXTRAS)}}
export const newId=()=>crypto.randomUUID().slice(0,8);
