import React, { useState } from 'react';
import { FaChevronRight } from 'react-icons/fa';

/** Collapsed-by-default row that keeps the long-form guidance one click away. */
export default function Details({ label, children }) {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <button type="button" className={`idetails${open ? ' idetails--open' : ''}`} onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <FaChevronRight size={11} /> {label}
      </button>
      {open && <div className="idetails__body">{children}</div>}
    </div>
  );
}
