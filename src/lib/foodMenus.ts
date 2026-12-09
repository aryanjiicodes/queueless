import type { ServiceSlug } from './types';

export interface StaticMenuItem {
  name: string;
  priceInr: number;
}

export type FoodOutletSlug = Extract<
  ServiceSlug,
  'canteen' | 'shakes-brother' | 'nescafe' | 'tapri'
>;

export const FOOD_DEMO_MENUS: Record<FoodOutletSlug, StaticMenuItem[]> = {
  canteen: [
    { name: 'Veg Thali', priceInr: 80 },
    { name: 'Chole Bhature', priceInr: 50 },
    { name: 'Samosa', priceInr: 15 },
    { name: 'Veg Sandwich', priceInr: 40 },
    { name: 'Fried Rice', priceInr: 60 },
    { name: 'Paneer Roll', priceInr: 50 },
  ],
  'shakes-brother': [
    { name: 'Chocolate Shake', priceInr: 80 },
    { name: 'Oreo Shake', priceInr: 90 },
    { name: 'Strawberry Shake', priceInr: 70 },
    { name: 'Cold Coffee', priceInr: 60 },
    { name: 'Mango Shake', priceInr: 70 },
    { name: 'Banana Shake', priceInr: 50 },
  ],
  nescafe: [
    { name: 'Hot Coffee', priceInr: 40 },
    { name: 'Cappuccino', priceInr: 60 },
    { name: 'Cold Coffee', priceInr: 70 },
    { name: 'Grilled Sandwich', priceInr: 60 },
    { name: 'Brownie', priceInr: 50 },
    { name: 'Hot Chocolate', priceInr: 65 },
  ],
  tapri: [
    { name: 'Masala Chai', priceInr: 15 },
    { name: 'Plain Maggi', priceInr: 35 },
    { name: 'Masala Maggi', priceInr: 45 },
    { name: 'Bun Maska', priceInr: 25 },
    { name: 'Bread Pakora', priceInr: 20 },
    { name: 'Cheese Maggi', priceInr: 55 },
  ],
};

export function isFoodOutletSlug(slug: string): slug is FoodOutletSlug {
  return slug in FOOD_DEMO_MENUS;
}

export function formatInr(amount: number): string {
  return `₹${amount}`;
}
