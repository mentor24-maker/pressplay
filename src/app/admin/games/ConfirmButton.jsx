"use client";
/** A submit button that asks "Are you sure?" first (PP-48), for Unpublish and Retire. */
export default function ConfirmButton({ message, children }) {
  return (
    <button type="submit" className="btn" onClick={(e) => { if (!window.confirm(`Are you sure? ${message}`)) e.preventDefault(); }}>
      {children}
    </button>
  );
}
