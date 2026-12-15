import { signedInFn,ZiteError } from 'zitejs/start';
import { z } from 'zod';
import { zite } from 'zitejs/db';
import { parseLayout,screenSchema,saveSchema } from './visual-design';
export * from './visual-design';
async function requireBuilderAdmin(email:string){const admin=await zite.appAdmins.findOne({filters:{email:email.toLowerCase()}});if(!admin)throw new ZiteError('FORBIDDEN','Only a D3 FOH manager can edit the app design.');}
export const getVisualLayout=signedInFn({method:'GET',description:'Loads a saved D3 FOH design'}).validator(z.object({screen:screenSchema})).handler(async({data,context})=>{await requireBuilderAdmin(context.user.email);const row=await zite.visualLayouts.findOne({filters:{screen:data.screen}});return parseLayout(data.screen,row?.layoutJson);});
export const saveVisualLayout=signedInFn({method:'POST',description:'Saves validated navigation and visual element settings'}).validator(saveSchema).handler(async({data,context})=>{await requireBuilderAdmin(context.user.email);await zite.visualLayouts.bulkCreate({records:[{screen:data.screen,layoutJson:JSON.stringify(data.layout),updatedBy:context.user.email.toLowerCase()}],matchOn:['screen']});return {success:true};});
