export const normalizeProductName = (name: string) => name.trim().toLowerCase().replace(/\s+/g, " ");

// Opt-in display-name suggestion. Never title-case tokens or infer brand spelling.
const genericWords=new Set(["areca","bag","bamboo","bowl","box","catering","cleaning","container","cotton","cup","disposable","dustbin","foil","food","glass","glove","kraft","lid","napkin","packaging","paper","plastic","plate","silver","spoon","steel","straw","tissue","tray","wooden"]);
export function suggestProductName(name:string,brands:readonly string[]=[]):string|null {
 const match=/^([ \t]*)([a-z]+)(?=\s|$)/.exec(name);
 if(!match||!genericWords.has(match[2]))return null;
 const leading=name.trimStart().toLowerCase();
 if(brands.some(raw=>{
  const brand=raw.trim().toLowerCase();
  return !!brand&&(leading===brand||leading.startsWith(brand+" ")||leading.startsWith(brand+"\t")||leading.startsWith(brand+"-"));
 }))return null;
 const index=match[1].length;
 return name.slice(0,index)+name[index].toUpperCase()+name.slice(index+1);
}
