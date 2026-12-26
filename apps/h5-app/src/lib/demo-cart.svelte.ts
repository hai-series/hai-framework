import { createContext } from 'svelte'
import * as m from '#lib/paraglide/messages.js'

export const products = [
  {
id: 1,
name: m.home_rec_watch,
price: 299,
icon: 'icon-[tabler--device-watch]',
},
  {
id: 2,
name: m.home_rec_earbuds,
price: 129,
icon: 'icon-[tabler--headphones]',
},
  {
id: 3,
name: m.home_rec_powerbank,
price: 89,
icon: 'icon-[tabler--battery-charging]',
},
  {
id: 4,
name: m.home_rec_bottle,
price: 49,
icon: 'icon-[tabler--bottle]',
},
  {
id: 5,
name: m.home_rec_tripod,
price: 259,
icon: 'icon-[tabler--device-camera-phone]',
},
  {
id: 6,
name: m.home_rec_lens,
price: 99,
icon: 'icon-[tabler--camera]',
},
]

type Product = typeof products[number]

/** 演示数据只在当前布局实例中存活，切换页签不重置，服务端请求间不共享。 */
export function createCart() {
  const items = $state(products.slice(0, 2).map((item, index) => ({ ...item, qty: index + 1 })))
  return {
    items,
    add(product: Product) {
      const item = items.find(item => item.id === product.id)
      if (item)
        item.qty++
      else
        items.push({ ...product, qty: 1 })
    },
  }
}

export const [getCart, setCart] = createContext<ReturnType<typeof createCart>>()
