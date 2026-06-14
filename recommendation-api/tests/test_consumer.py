from app.models import Purchase


async def test_purchase_insert_and_find():
    await Purchase(user_id="u0", product_id="p0", store_id="s0", quantity=3).insert()
    doc = await Purchase.find_one(Purchase.user_id == "u0", Purchase.product_id == "p0")
    assert doc is not None and doc.quantity == 3
