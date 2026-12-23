/** "3 of 5", with a bar. */
export function Progress({ finished, total }: { finished: number; total: number }) {
  return (
    <>
      {finished} of {total}
      <div className="progress">
        <div style={{ width: `${total && (100 * finished) / total}%` }} />
      </div>
    </>
  );
}
