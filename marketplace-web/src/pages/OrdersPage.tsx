import { useOrders } from '../hooks/queries';

export function OrdersPage() {
  const { data: orders, isLoading, isError, error } = useOrders();

  if (isLoading) return <p className="text-gray-500">Loading orders…</p>;
  if (isError) return <p className="text-red-600">Failed to load: {(error as Error).message}</p>;

  return (
    <div>
      <h1 className="mb-4 text-2xl font-bold">Your orders</h1>
      {orders && orders.length === 0 && <p className="text-gray-500">No orders yet.</p>}
      <ul className="flex flex-col gap-4">
        {orders?.map((order) => (
          <li key={order.id} className="rounded-lg border bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="font-mono text-sm text-gray-500">
                #{order.id.slice(0, 8)}
              </span>
              <span className="text-sm text-gray-500">
                {new Date(order.createdAt).toLocaleDateString()}
              </span>
              <span className="font-bold">${Number(order.total).toFixed(2)}</span>
            </div>
            <ul className="mt-2 text-sm text-gray-700">
              {order.items.map((item) => (
                <li key={item.id}>
                  {item.quantity} × {item.productId.slice(0, 8)} @ $
                  {Number(item.unitPrice).toFixed(2)}
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
    </div>
  );
}
