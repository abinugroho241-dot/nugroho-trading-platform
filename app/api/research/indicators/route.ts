import { registry } from "../../../../lib/indicators/engine";
export function GET(){return Response.json({indicators:registry.map(([id,name])=>({id,name})),version:"0.3.0",customFormula:"DECLARATIVE_JSON",execution:"DETERMINISTIC"});}
