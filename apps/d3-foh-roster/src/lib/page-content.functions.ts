import { signedInFn } from 'zitejs/start';
import { z } from 'zod';
import { zite } from 'zitejs/db';
import { screenSchema } from './visual-design';
import { parseBlock,type PageContent } from './page-content';
export const getPageContent=signedInFn({method:'GET',description:'Reads saved page block content for the signed-in roster'}).validator(z.object({screen:screenSchema})).handler(async({data})=>{const {records}=await zite.pageBlocks.findAll({filters:{screen:data.screen},limit:500});const content:PageContent={};for(const row of records)if(row.blockId)content[row.blockId]=parseBlock(row.contentJson);return content;});
