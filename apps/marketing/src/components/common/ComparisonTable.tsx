import { RiCheckLine, RiSubtractLine } from '@remixicon/react';
import { cx } from '@/lib/utils';

export interface ComparisonColumn {
  name: string;
  highlight?: boolean;
}

export interface ComparisonRow {
  name: string;
  values: (string | boolean)[];
}

const Cell = ({ value }: { value: string | boolean }) => {
  if (value === true) {
    return <RiCheckLine className='mx-auto size-4 text-gray-950' aria-label='Yes' />;
  }
  if (value === false) {
    return <RiSubtractLine className='mx-auto size-4 text-gray-300' aria-label='No' />;
  }
  return <span className='text-sm text-gray-700'>{value}</span>;
};

/** Feature-by-feature table with the CoderScreen column tinted. */
export const ComparisonTable = ({
  columns,
  rows,
}: {
  columns: ComparisonColumn[];
  rows: ComparisonRow[];
}) => (
  <div className='overflow-x-auto px-6 pb-20 md:px-10'>
    <table className='w-full min-w-[560px] border-collapse text-left'>
      <thead>
        <tr className='border-b border-gray-200'>
          <th className='py-4 pr-4 text-xs font-medium uppercase tracking-[0.06em] text-gray-500'>
            Feature
          </th>
          {columns.map((column) => (
            <th
              key={column.name}
              className={cx(
                'w-40 px-4 py-4 text-center text-sm font-medium',
                column.highlight ? 'rounded-t-xl bg-[#f4f5f7] text-gray-950' : 'text-gray-500'
              )}
            >
              {column.name}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row, rowIndex) => (
          <tr key={row.name} className='border-b border-gray-100 last:border-0'>
            <td className='py-4 pr-4 text-sm text-gray-950'>{row.name}</td>
            {row.values.map((value, index) => (
              <td
                key={columns[index]?.name ?? index}
                className={cx(
                  'px-4 py-4 text-center',
                  columns[index]?.highlight && 'bg-[#f4f5f7]',
                  columns[index]?.highlight && rowIndex === rows.length - 1 && 'rounded-b-xl'
                )}
              >
                <Cell value={value} />
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);
