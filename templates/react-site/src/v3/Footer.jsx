// Site name, address, legal text and links: only what the source has. No footer and no address: no footer at all.
import React from 'react';
import { Block } from './Blocks.jsx';

const hasAddress = (node) => !!node && typeof node === 'object' && (node.address === true || Object.values(node).some(hasAddress));

export default function Footer({ content, edge }) {
  const { site = {}, footer = {}, sections = [] } = content;
  const blocks = footer.blocks || [];
  // an address the page shows nowhere else (it stood in the header)
  const extra = !hasAddress(blocks) && !hasAddress(sections) && site.address?.length ? site.address : null;
  if (!blocks.length && !extra) return null;
  const address = blocks.filter((b) => b.address);
  const rest = blocks.filter((b) => !b.address);
  return (
    <footer className={edge ? 'ft edge' : 'ft'}>
      {site.name && <div className="fn">{site.name}</div>}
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
