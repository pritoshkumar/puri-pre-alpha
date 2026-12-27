// The full map uses the actual source-indexed mapped barriers, not synthetic plot/street walls.
export async function mappedWallLines(world){
 const entries=world.index.tiles.filter(t=>t.barriers>0),all=[];
 try{
   for(const entry of entries){
     const tile=await world.tile(entry.key);
     if(!tile||tile.key!==entry.key||!Array.isArray(tile.barriers)||tile.barriers.length!==entry.barriers)throw Error('barrier tile count '+entry.key);
     for(const b of tile.barriers){
       if(b.src!=='osm'||!/^way\/\d+(?:#\d+)?$/.test(b.id)||!Array.isArray(b.line)||b.line.length<2||!b.line.every(p=>p.length===2&&p.every(Number.isFinite)))throw Error('invalid mapped barrier');
       all.push({id:b.id,src:b.src,line:b.line,closed:b.closed===true});
     }
   }
   return all;
 }catch(error){world.notes.push('Mapped wall layer could not be loaded: '+String(error.message??error));return [];}
}
