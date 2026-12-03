import {suggestProductName} from "./product-name";
export function NameSuggestion({name,brands,apply,disabled=false}:{name:string;brands:readonly string[];apply:(value:string)=>void;disabled?:boolean}){
 const suggested=suggestProductName(name,brands);
 if(!suggested)return null;
 return <div className="name-suggestion">
  <small>Suggested name: <strong>{suggested}</strong></small>
  <button type="button" className="secondary" disabled={disabled} onClick={()=>apply(suggested)}>Use suggested name</button>
  <small>Only the first letter changes. Review brand spelling before applying.</small>
 </div>;
}
