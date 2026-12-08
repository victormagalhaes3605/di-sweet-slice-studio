import { createContext, useContext, useState, type ReactNode } from 'react';
import type { CartItem } from './data';
type CartState={items:CartItem[];add:(item:CartItem)=>void;change:(index:number,quantity:number)=>void;remove:(index:number)=>void;clear:()=>void};
const Context=createContext<CartState|null>(null);
export function BakeryProvider({children}:{children:ReactNode}){const [items,setItems]=useState<CartItem[]>([]);return <Context.Provider value={{items,add:item=>setItems(old=>[...old,item]),change:(index,quantity)=>setItems(old=>old.map((item,i)=>i===index?{...item,quantity:Math.max(1,Math.min(20,quantity))}:item)),remove:index=>setItems(old=>old.filter((_,i)=>i!==index)),clear:()=>setItems([])}}>{children}</Context.Provider>;}
export function useCart(){const cart=useContext(Context);if(!cart)throw new Error('Carrinho indisponível');return cart;}
