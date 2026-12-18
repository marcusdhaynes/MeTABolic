import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mealFoodSlot,transferMealFood} from '../public/planner.mjs';
import {ingredientSymbol,ingredientIcon,ingredientIconHTML} from '../public/meal-vision.mjs';
const date='2026-12-18',other='2026-12-17';
test('quick add uses last meal on selected date and initial fallback creates one',()=>{
 let i=0;const uid=()=>String(++i),d={boardSlots:[],foods:[]};
 assert.equal(mealFoodSlot(d,date,'recent',uid).label,'Meal 01');
 const second=mealFoodSlot(d,date,'new',uid);
 mealFoodSlot(d,other,'new',uid);
 assert.equal(mealFoodSlot(d,date,'recent',uid),second);
 assert.equal(mealFoodSlot(d,date,'missing',uid),null);
 assert.equal(d.boardSlots.length,3);
});
test('moving preserves journal identity, quantity and nutrition; removal is date scoped',()=>{
 let i=0;const uid=()=>String(++i),d={boardSlots:[],foods:[]};
 const a=mealFoodSlot(d,date,'first',uid),b=mealFoodSlot(d,date,'new',uid);
 const entry={id:'food',date,slotId:a.id,meal:a.label,grams:123,nutrients:{kcal:456}};
 d.foods.push(entry);
 assert.equal(transferMealFood(d,date,'food',a.id,uid),false);
 assert.equal(transferMealFood(d,other,'food',null,uid),false);
 assert.equal(transferMealFood(d,date,'food',b.id,uid),true);
 assert.deepEqual(entry,{id:'food',date,slotId:b.id,meal:b.label,grams:123,nutrients:{kcal:456}});
 assert.equal(transferMealFood(d,date,'food',null,uid),true);
 assert.equal(d.foods.length,0);assert.equal(d.boardSlots.length,2);
});
test('icons distinguish dishes, ingredients, drinks and desserts',()=>{
 const foods={'Big Mac':'🍔','chicken pizza':'🍕','French fries':'🍟','chicken breast':'🍗','steak':'🥩','rice':'🍚','sweet potato':'🍠','peach':'🍑','bubble tea':'🧋','watermelon':'🍉','cupcake':'🧁','Nasi goreng':'🍚','coffee':'☕','unknown':'🍽️'};
 for(const [name,symbol] of Object.entries(foods))assert.equal(ingredientSymbol(name),symbol,name);
});

test('compound food labels use dish-specific illustrations, including catalog inversions',()=>{
 const cases={
 'Pasta Salad':['🥗','🍝'],'Salad, Pasta With Vegetables':['🥗','🍝'],'Macaroni Salad':['🥗','🍝'],'Pasta And Chicken Salad':['🥗','🍝'],
 'Potato Salad':['🥗','🥔'],'Fruit Salad':['🥗','🍓'],'Tuna Salad':['🥗','🐟'],'Chicken Caesar Salad':['🥗','🍗'],
 'Egg Salad Sandwich':['🥪','🥗'],'Salad Dressing':['🫗',''],'Olive Oil':['🫗',''],'Chicken Noodle Soup':['🍜','🍗'],
 'Cheesecake':['🍰',''],'Chocolate Milk':['🥛','🍫'],'Mango Juice':['🧃','🥭'],'Fried Rice':['🍚','🍳'],
 'Sushi':['🍣',''],'Gyoza':['🥟',''],'Korean Kimbap':['🍣',''],'Nasi Uduk':['🍚','🥥'],'Bawang Putih':['🧄',''],
 'Pistachios':['🥜',''],'Raspberries':['🫐',''],'Quinoa':['🌾',''],'Pumpkin':['🎃',''],'Avocados':['🥑',''],'Coffee':['☕',''],'Steak':['🥩',''],
 'بيتزا':['🍕',''],'مرغ':['🍗',''],'Salad Buah':['🥗','🍓'],'Unknown':['🍽️','']
 };
 for(const [name,[symbol,accent]] of Object.entries(cases))assert.deepEqual(ingredientIcon(name),{symbol,accent},name);
 assert.match(ingredientIconHTML('Pasta Salad'),/food-illustration-composite.*🥗.*🍝/);
 assert.doesNotMatch(ingredientIconHTML('<img onerror=alert(1)>'),/<img/);
});

test('meal tokens snap inside the outline and avoid an occupied position',async()=>{
 const {snapMealPosition,mealFoodPositions}=await import('../public/planner.mjs');
 const p=snapMealPosition({x:1.06,y:0},[{x:.65,y:0,radius:.22}],.22);
 assert.ok(Math.hypot(p.x,p.y)<=.751);
 assert.ok(Math.hypot(p.x-.65,p.y)>=.39);
 const exact={x:-.4,y:.2};assert.deepEqual(snapMealPosition(exact,[],.22),exact);
 const data={foods:[{id:'food',date,slotId:'s'}],boardSlots:[{id:'s',date,kind:'meal',label:'Meal 01'}]};
 assert.equal(transferMealFood(data,date,'food','s',()=>'',exact),true);
 assert.ok(Math.hypot(...Object.values(mealFoodPositions(data.foods).get('food')).slice(0,2))<=.211);
});

test('every additional visible food shrinks all tokens, with slight overlap at most',async()=>{
 const {mealFoodPositions,mealFoodRadius,raiseMealFood}=await import('../public/planner.mjs');
 assert.ok(mealFoodRadius(1)>=.75);
 for(let count=1;count<=20;count++){
  if(count>1)assert.ok(mealFoodRadius(count)<mealFoodRadius(count-1));
  const entries=Array.from({length:count},(_,i)=>({id:String(i),mealPosition:{x:0,y:0}}));
  const placed=[...mealFoodPositions(entries).values()];
  for(let i=0;i<placed.length;i++){const a=placed[i];assert.ok(Math.hypot(a.x,a.y)+a.radius<=.971);
   for(const b of placed.slice(i+1))assert.ok(Math.hypot(a.x-b.x,a.y-b.y)>=1.72*a.radius);}
 }
 const items=[{id:'a'},{id:'b'},{id:'c'}];raiseMealFood(items,items[1]);raiseMealFood(items,items[0]);assert.ok(items[0].mealLayer>items[1].mealLayer);
});
