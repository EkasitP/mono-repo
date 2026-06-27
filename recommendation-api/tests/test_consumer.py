from app.consumer import handle_cancellation, handle_order
from app.models import Purchase
from app.purchase import record_purchase, revert_purchase


async def test_record_purchase_upsert_increments():
    await record_purchase("u1", "p1", "s1", 3)
    await record_purchase("u1", "p1", "s1", 7)
    doc = await Purchase.find_one(Purchase.user_id == "u1", Purchase.product_id == "p1")
    assert doc is not None and doc.quantity == 10


async def test_record_purchase_distinct_users():
    await record_purchase("u1", "p1", "s1", 5)
    await record_purchase("u2", "p1", "s1", 2)
    docs = await Purchase.find(Purchase.product_id == "p1").to_list()
    assert {d.user_id: d.quantity for d in docs} == {"u1": 5, "u2": 2}


async def test_handle_order_records_each_item():
    await handle_order({
        "orderId": "o1", "userId": "uX",
        "items": [
            {"productId": "pA", "storeId": "s1", "quantity": 2, "unitPrice": 9.99},
            {"productId": "pB", "storeId": "s1", "quantity": 1, "unitPrice": 5.00},
        ],
    })
    docs = await Purchase.find(Purchase.user_id == "uX").to_list()
    assert {d.product_id: d.quantity for d in docs} == {"pA": 2, "pB": 1}


async def test_revert_purchase_decrements_and_floors_at_zero():
    await record_purchase("u1", "p1", "s1", 5)
    await revert_purchase("u1", "p1", "s1", 3)
    doc = await Purchase.find_one(Purchase.user_id == "u1", Purchase.product_id == "p1")
    assert doc is not None and doc.quantity == 2

    # Over-reverting floors at 0, never negative.
    await revert_purchase("u1", "p1", "s1", 10)
    doc = await Purchase.find_one(Purchase.user_id == "u1", Purchase.product_id == "p1")
    assert doc is not None and doc.quantity == 0


async def test_revert_purchase_unknown_is_noop():
    await revert_purchase("ghost", "p1", "s1", 1)
    doc = await Purchase.find_one(Purchase.user_id == "ghost", Purchase.product_id == "p1")
    assert doc is None


async def test_handle_cancellation_reverts_each_item():
    items = [
        {"productId": "pA", "storeId": "s1", "quantity": 2, "unitPrice": 9.99},
        {"productId": "pB", "storeId": "s1", "quantity": 1, "unitPrice": 5.00},
    ]
    await handle_order({"orderId": "o1", "userId": "uX", "items": items})
    await handle_cancellation({"orderId": "o1", "userId": "uX", "items": items})
    docs = await Purchase.find(Purchase.user_id == "uX").to_list()
    assert {d.product_id: d.quantity for d in docs} == {"pA": 0, "pB": 0}
