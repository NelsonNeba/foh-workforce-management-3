import { signedInFn, ZiteError } from 'zitejs/start';
import { zite } from 'zitejs/db';
import { extrasSchema,parseExtras } from './design-extras';
async function requireAdmin(email:string){const admin=await zite.appAdmins.findOne({filters:{email:email.toLowerCase()}});if(!admin)throw new ZiteError('FORBIDDEN','Only a D3 FOH manager can edit the app design.');}
export const getDesignExtras=signedInFn({method:'GET',description:'Loads reusable design styles, components and comments'}).handler(async({context})=>{await requireAdmin(context.user.email);const row=await zite.pageBlocks.findOne({filters:{blockKey:'global:extras'}});return parseExtras(row?.contentJson);});
export const saveDesignExtras=signedInFn({method:'POST',description:'Saves reusable design styles, components and comments'}).validator(extrasSchema).handler(async({data,context})=>{await requireAdmin(context.user.email);await zite.pageBlocks.bulkCreate({records:[{blockKey:'global:extras',screen:'global',blockId:'extras',contentJson:JSON.stringify(data),updatedBy:context.user.email.toLowerCase()}],matchOn:['blockKey']});return {success:true};});
