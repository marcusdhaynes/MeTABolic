import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mealFoodSlot,transferMealFood} from '../public/planner.mjs';
import {ingredientSymbol} from '../public/meal-vision.mjs';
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
