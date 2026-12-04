import test from "node:test";
import assert from "node:assert/strict";
import {catalogueView} from "../src/features/catalogue-browser/view.mjs";
test("PIM synthetic 1000 families / 5000 variants: full-corpus search and combined filters",t=>{
 const workspace={departments:{Packaging:["Trays","Cups"]},collections:["Restaurant"],families:Array.from({length:1000},(_,i)=>({id:"f"+i,name:"Product "+String(i).padStart(4,"0"),category:i%2?"Trays":"Cups",collections:i%2?["Restaurant"]:[],photo:"",gallery:[],variants:Array.from({length:5},(_,j)=>({id:"v"+i+"-"+j,variant:(j+1)*100+" ml",brand:"Brand "+j,unit:"Pack",sku:"SKU"+i+"-"+j,ready:true,rate:"10.00"}))}))};
 const start=performance.now();
 assert.equal(catalogueView(workspace).length,1000);
 assert.deepEqual(catalogueView(workspace,{query:"SKU999-4",department:"Packaging",category:"Trays",collection:"Restaurant",brand:"brand:brand 4"}).map(f=>f.id),["f999"]);
 assert.equal(catalogueView(workspace,{category:"Cups"}).length,500);
 t.diagnostic("Three in-memory queries on synthetic data: "+(performance.now()-start).toFixed(1)+" ms (not end-to-end latency)");
});
