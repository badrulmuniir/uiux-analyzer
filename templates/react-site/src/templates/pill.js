// Class map for the Pill template. Sizes and colours: reference/theme3 (README.md, Main.dc.html).
// Starts from the sidebar map (same font, greys, chips, contrast guard) and changes what theme3 changes.
// Phone below 768px (md). Brand colour only on chipFirst and cardFirst.
import sidebar from './sidebar.js';

const small = 'text-[12px] leading-[18px]';
const intro = 'text-[14px] leading-[22px] text-[#3C3C3C]';
const heading = 'font-medium tracking-[-0.02em]';
const soft = 'shadow-[0_0_24px_rgba(0,0,0,0.09)]';
const chip = 'inline-flex items-center justify-center h-11 px-6 rounded-full text-[12px] font-medium no-underline';
const field = 'block w-full box-border border border-[#767676] bg-[#FDFDFD] px-[22px] text-[16px] md:text-[12px] text-black';
const card = 'box-border rounded-[32px] md:rounded-[36px] md:flex-1 md:basis-[300px] md:min-w-0';

export default {
  ...sidebar,
  name: 'pill',
  sidebar: false,
  linkHeader: true,
  page: 'tpl-pill min-h-screen bg-[#FDFDFD] text-black antialiased',
  shell: '',
  container: 'box-border max-w-[1180px] mx-auto px-4 pt-3 pb-10 md:px-8 md:pt-6 md:pb-20',
  // floating pill, 60 high; on a phone the links are behind the Menu button
  header: `box-border bg-[#FDFDFD] rounded-[30px] ${soft} mb-10 md:mb-14 min-h-[60px] py-2 pr-2 pl-2 md:pl-6 md:pr-[10px] md:flex md:items-center`,
  headerIn: 'w-full flex flex-wrap items-center justify-between gap-x-3',
  brand: 'text-[14px] leading-[19px] font-medium text-black no-underline inline-flex items-center gap-2 min-h-[44px] pl-3 md:pl-0 rounded-full',
  menu: 'basis-full pt-1 pb-1 md:!flex md:basis-0 md:grow md:flex-wrap md:items-center md:justify-end md:gap-2 md:p-0 md:[&>ul:first-child:not(:only-child)]:mx-auto',
  navList: 'flex flex-col md:flex-row md:flex-wrap gap-[2px] list-none m-0 p-0',
  navLink: 'flex items-center min-h-[44px] md:min-h-[36px] px-4 rounded-full text-[12px] leading-[19px] no-underline hover:bg-[#F6F6F6]',
  navText: 'flex items-center min-h-[44px] md:min-h-[36px] px-4 text-[12px] text-[#6E6E6E]',
  actions: 'mt-3 pt-3 border-t border-[#EFEFEF] md:mt-0 md:pt-0 md:border-0 md:items-center',
  navButton: `${chip} md:h-10 md:px-[22px] self-start my-1 md:my-0 bg-[#EFEFEF] text-[#101010] hover:bg-[#E4E4E4]`,
  main: '',
  // links that stand on their own are 44px targets on a phone, with room between neighbours
  linkLine: '[&_a]:inline-flex [&_a]:items-center [&_a]:min-h-[44px] md:[&_a]:min-h-0 [&_a]:mr-4',
  hero: 'mt-12 md:mt-[72px] first:mt-0',
  section: 'mt-12 md:mt-[72px] first:mt-0',
  heroTitle: `m-0 max-w-[680px] text-[32px] leading-10 md:text-[46px] md:leading-[54px] ${heading} text-black`,
  heroBody: `mt-[18px] mb-0 ${intro} max-w-[520px]`,
  // a <p> needs line height 1.5 (WCAG 1.4.12), not the heading's 54px; the margins keep one line where the board has it
  lead: `text-[32px] leading-[1.5] -my-1 md:text-[46px] md:-my-[7px] ${heading} text-[#6E6E6E] max-w-[680px]`,
  // the big picture under the hero (used for wide pictures only, see Section.jsx)
  heroPicture: 'mt-10 [&_figure]:m-0 [&_img]:m-0 [&_img]:w-full [&_img]:max-w-none [&_img]:aspect-[16/7] [&_img]:object-cover [&_img]:rounded-[32px] md:[&_img]:rounded-[36px] [&_img]:bg-[#EFEFEF]',
  chipRow: 'flex flex-wrap items-center gap-[10px] mt-6',
  chip: `${chip} bg-[#EFEFEF] text-[#101010] hover:bg-[#E4E4E4]`,
  chipFirst: `${chip} bg-[color:var(--chip-bg)] text-[color:var(--chip-text)] hover:brightness-95`,
  chipText: 'inline-flex items-center h-11 m-0 text-[12px] text-[#6E6E6E]',
  button: `${chip} mt-6 bg-[#EFEFEF] text-[#101010]`,
  h2: `m-0 mb-2 text-[27px] leading-[34px] ${heading} text-black`,
  p: `mt-2 mb-0 ${intro} max-w-[560px]`,
  grid: 'flex flex-col md:flex-row md:flex-wrap gap-5 list-none p-0 m-0 mt-7',
  card: `${card} flex flex-col gap-3 p-[25px] bg-[#EFEFEF] min-h-[200px] [&>*:last-child]:mt-auto [&_h3]:m-0 [&_p]:m-0 [&_p]:text-[12px] [&_p]:leading-[18px] [&_figure]:m-0`,
  // a card with a picture: picture on top (4:3, edge to edge), the rest 20px in. Only the drawing order changes.
  photoCard: `${card} flex flex-col gap-2 overflow-hidden pb-5 bg-[#FDFDFD] ${soft} [&>*]:mx-5 [&>figure]:order-first [&>figure]:!mx-0 [&>figure]:!mt-0 [&>figure]:mb-3 [&_figcaption]:px-5 [&_img]:m-0 [&_img]:w-full [&_img]:max-w-none [&_img]:aspect-[4/3] [&_img]:object-cover [&_img]:rounded-none [&_img]:shadow-none [&_h3]:my-0 [&_p]:my-0 [&_p]:text-[12px] [&_p]:leading-[18px] [&:not(:has(figure))]:pt-5`,
  // a very short paragraph in a picture card (a price, a category) is a tag chip, where the source has it
  tag: 'self-start inline-flex items-center min-h-6 px-3 rounded-full bg-[#EFEFEF] !text-[11px] font-medium text-[#3C3C3C]',
  items: 'flex flex-col md:flex-row md:flex-wrap gap-5 list-none p-0 m-0 mt-7',
  item: `${card} p-[25px] bg-[#EFEFEF] [&_p]:m-0 [&_p]:text-[12px] [&_p]:leading-[18px]`,
  img: `block max-w-full h-auto rounded-[28px] ${soft} my-7`,
  gallery: `grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 items-start mt-7 [&_img]:my-0`,
  media: 'grid gap-5 md:grid-cols-2 items-center mt-7 [&_img]:my-0',
  quote: 'mt-7 mx-0 mb-0 rounded-[32px] md:rounded-[36px] bg-[#EFEFEF] p-6 md:p-9 text-[16px] leading-6 text-[#101010] [&_p]:my-2 [&_cite]:block [&_cite]:text-[12px] [&_footer]:text-[12px]',
  tableWrap: 'overflow-x-auto mt-7 rounded-[28px] border-2 border-[#EFEFEF]',
  form: 'flex flex-col gap-[14px] max-w-[480px] mt-[18px]',
  input: `${field} h-11 rounded-full`,
  textarea: `${field} rounded-[28px] py-[14px] leading-[18px] resize-y`,
  submit: 'self-start mt-2 inline-flex items-center justify-center h-11 px-7 rounded-full border-0 bg-[#101010] text-white text-[12px] font-medium cursor-pointer hover:bg-[#2B2B2B]',
  footer: `box-border flex items-center mt-12 md:mt-[72px] min-h-[58px] border-2 border-[#EFEFEF] shadow-[0_2px_14px_rgba(0,0,0,0.06)] px-6 md:px-7 ${small} text-[#3C3C3C]`,
};
