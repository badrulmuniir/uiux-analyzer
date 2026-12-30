// Site name, address, legal text and links: only what the source has. No footer and no address: no footer at all.
import React from 'react';
import { Block, Linked, plain } from './Blocks.jsx';
import Rich from './Rich.jsx';

const hasAddress = (node) => !!node && typeof node === 'object' && (node.address === true || Object.values(node).some(hasAddress));

export default function Footer({ content, edge }) {
  const { site = {}, footer = {}, sections = [] } = content;
  const blocks = footer.blocks || [];
  // an address the page shows nowhere else (it stood in the header)
  const extra = !hasAddress(blocks) && !hasAddress(sections) && site.address?.length ? site.address : null;
  // No footer on the source page: none here, except on a phone for a long name, which the menu bar may shorten
  const onlyName = !blocks.length && !extra;
  if (onlyName && !(site.name?.length > 20)) return null;
  const address = blocks.filter((b) => b.address);
  // A line of the footer that is just the site name is shown as the footer's name, not a second time. It keeps its
  // heading level or its link.
  const isName = (b) => ['p', 'h', 'link'].includes(b.t) && !b.address && plain(b.html) === plain(site.name);
  const own = blocks.find((b) => isName(b) && b.t !== 'p') || blocks.find(isName);
  const rest = blocks.filter((b) => !b.address && !isName(b));
  const Name = own?.t === 'h' ? `h${Math.min(Math.max(own.level || 2, 1), 6)}` : 'div';
  return (
    <footer className={['ft', edge && 'edge', onlyName && 'narrow'].filter(Boolean).join(' ')}>
      {site.name && (
        <Name className="fn">
          {own?.t === 'link' ? <Linked href={own.href}><Rich html={own.html} /></Linked> : own ? <Rich html={own.html} /> : site.name}
        </Name>
      )}
      {(address.length > 0 || extra) && (
        <div className="col">
          {address.map((b, i) => <Block key={i} b={b} />)}
          {extra && <address>{extra.map((line, i) => <span key={i}>{line}<br /></span>)}</address>}
        </div>
      )}
      {rest.length > 0 && <div className="col">{rest.map((b, i) => <Block key={i} b={b} />)}</div>}
    </footer>
  );
}
