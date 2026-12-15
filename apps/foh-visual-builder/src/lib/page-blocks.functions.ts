import { signedInFn, ZiteError } from 'zitejs/start';
import { z } from 'zod';
import { zite } from 'zitejs/db';
import { screenSchema } from './visual-design';
import { blockContentSchema,parseBlock,type PageContent } from './page-content';
async function requireBuilderAdmin(email:string){const admin=await zite.appAdmins.findOne({filters:{email:email.toLowerCase()}});if(!admin)throw new ZiteError('FORBIDDEN','Only a D3 FOH manager can edit the app design.');}
export const getPageContent=signedInFn({method:'GET',description:'Loads individual editable page blocks'}).validator(z.object({screen:screenSchema})).handler(async({data,context})=>{await requireBuilderAdmin(context.user.email);const {records}=await zite.pageBlocks.findAll({filters:{screen:data.screen},limit:500});const content:PageContent={};for(const row of records)if(row.blockId)content[row.blockId]=parseBlock(row.contentJson);return content;});
export const savePageBlock=signedInFn({method:'POST',description:'Autosaves one validated page block and its nested items'}).validator(z.object({screen:screenSchema,blockId:z.string().regex(/^[a-zA-Z0-9_.:-]{1,100}$/),content:blockContentSchema})).handler(async({data,context})=>{await requireBuilderAdmin(context.user.email);await zite.pageBlocks.bulkCreate({records:[{blockKey:data.screen+':'+data.blockId,screen:data.screen,blockId:data.blockId,contentJson:JSON.stringify(data.content),updatedBy:context.user.email.toLowerCase()}],matchOn:['blockKey']});return {success:true};});
