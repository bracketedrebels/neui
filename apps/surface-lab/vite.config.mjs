import tailwind from '@tailwindcss/vite'
import { neuiLandscape } from '@neui-tools/landscape/vite'
export default { plugins: [neuiLandscape({ entry: 'style.css', auto:false }), tailwind()] }
