// Adapt only the LAB build output. Never rewrite mobile sources on disk.
import assert from 'node:assert/strict';
export function design(name, input) {
  let code = input;
  function swap(before, after) {
    assert(code.includes(before), name + ' missing ' + before);
    code = code.replace(before, after);
  }
  if (name === 'theme') {
    code =
      code.slice(0, code.indexOf('export const theme')) +
      "export { palette as theme } from '../appearance';import {palette as c} from '../appearance';\n" +
      code.slice(code.indexOf('export const s ='));
    swap(
      'flex: 1, backgroundColor: c.surface',
      'flex: 1, backgroundColor: c.soft',
    );
    swap('padding: 20', 'padding: 16');
    swap('fontSize: 21', 'fontSize: 19');
    swap('fontSize: 17', 'fontSize: 16');
    swap('fontSize: 30', 'fontSize: 28');
  }
  if (name === 'inventory') {
    code =
      "import {UI} from '../controls';import {useBasket,takeAction} from '../basket';\n" +
      code;
    swap(
      'const searching = !!query.trim()',
      'const searching = lowOnly || !!query.trim()',
    );
    swap(
      'const visible = useMemo(',
      `const [lowOnly,filterLow]=useState(false);
 const cart=useBasket(shoppingRows);
 useEffect(()=>{
 if(disabled)return;
 const action=takeAction()
 if(shopping && action==='plan')setPanel('plan')
 if(tab===0 && action==='add')setEditor({mode:'new',place:null})
 if(tab===0 && action==='low')filterLow(true)
 },[disabled,shopping,tab])
 const visible = useMemo(`,
    );
    swap(
      'searchItems(list, query, shopping)',
      'searchItems(list, query, shopping || lowOnly)',
    );
    swap(
      '[query, shopping, list, activePlace]',
      '[query, shopping, list, activePlace, lowOnly]',
    );
    swap(
      's.line,\n            s.row,',
      `s.row,{backgroundColor:c.surface,borderWidth:1,borderColor:c.border,borderRadius:18,paddingVertical:12,paddingHorizontal:10,marginVertical:4,gap:6},`,
    );
    swap('width < 350', 'width < 375');
    swap(
      '<ItemIcon autoLoad',
      `{shopping && <Pressable accessibilityRole="checkbox" accessibilityLabel={'No carrinho · '+item.name} accessibilityState={{checked:cart.marked(item)}} hitSlop={6} onPress={e=>{e.stopPropagation();cart.toggle(item)}}><Icon size={26} color={c.primary} name={cart.marked(item)?'checkbox-marked-circle':'checkbox-blank-circle-outline'}/></Pressable>}
 <ItemIcon autoLoad`,
    );
    swap('label="Comprei"', 'label="Repor"');

    swap(
      '{header}',
      `{header}
 {shopping && shoppingRows.length>0 && <UI.Card style={{padding:12}}>
 <View style={s.row}><Text style={[s.label,s.grow]}>{cart.checked.length} de {shoppingRows.length} no carrinho</Text>
 {cart.checked.length>0 && <Pressable disabled={disabled} accessibilityRole="button" hitSlop={8} onPress={()=>{const x=cart.checked[0];if(x.planned)setPanel(x);else setEditor({mode:'buy',item:x})}}><Text style={s.link}>Confirmar 1.º</Text></Pressable>}</View>
 <UI.ProgressBar label="No carrinho" value={100*cart.checked.length/shoppingRows.length}/>
 </UI.Card>}`,
    );
    swap(
      '{notice}',
      `{notice}
 {tab===0 && items.length>0 && <View style={[s.row,{flexWrap:"wrap"}]}>{['Todos · '+items.length,'Stock baixo · '+items.filter(needsShopping).length].map((label,i)=><Pressable key={i} accessibilityRole="button" accessibilityState={{selected:lowOnly===!!i}} onPress={()=>filterLow(!!i)} style={{borderRadius:18,paddingHorizontal:14,paddingVertical:10,backgroundColor:lowOnly===!!i?c.primary:c.surface}}><Text style={[s.label,{color:lowOnly===!!i?c.surface:c.ink}]}>{label}</Text></Pressable>)}</View>}`,
    );
    code = code
      .replaceAll("setQuery('');", "filterLow(false);setQuery('');")
      .replaceAll('paddingHorizontal: 20', 'paddingHorizontal: 16');
    swap(
      'search: {\n    backgroundColor: c.soft,',
      'search: {\n    backgroundColor: c.surface,borderWidth:1,borderColor:c.border,',
    );
  }
  // Rebuild module-level styles when the user changes theme.
  if (/^((export )?const \w+ = )StyleSheet.create\(\{/m.test(code)) {
    code =
      "import {themed as labStyles} from '../appearance';\n" +
      code.replace(
        /^((?:export )?const \w+ = )(StyleSheet\.create\(\{[\s\S]*?^\}\));/gm,
        '$1labStyles(()=>$2);',
      );
  }
  return code;
}
