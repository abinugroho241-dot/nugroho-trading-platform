import {emailConfig} from "../../../../lib/alerts/email";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export async function GET(){
 if(process.env.VERCEL_ENV!=="preview"||process.env.VERCEL_GIT_COMMIT_REF!=="feature/nhc-ese-research")return Response.json({status:"PREVIEW_ONLY"},{status:403});
 return Response.json({emailConfigured:!!emailConfig(),monitorActive:false,deliveryVerified:false,reason:"LIVE_MONITOR_AND_PERSISTENT_STATE_NOT_CONNECTED"},{headers:{"Cache-Control":"no-store"}});
}
