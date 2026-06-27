import { Type, type FunctionDeclaration } from '@google/genai';

// Tools the voice assistant can call. Descriptions are in Thai because the
// assistant speaks Thai by default and the language steers tool selection.
// Executors live in toolExecutors.ts and bridge to Prisma + the specialist
// clients — the same data the storefront serves.
export const FUNCTION_DECLARATIONS: FunctionDeclaration[] = [
  {
    name: 'search_products',
    description:
      'ค้นหาสินค้าใน marketplace ด้วยคำค้น (รองรับภาษาไทยและอังกฤษ) คืนรายการสินค้าพร้อมราคาและสต็อกล่าสุด ใช้เมื่อผู้ใช้ถามหาหรืออยากดูสินค้า',
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: {
          type: Type.STRING,
          description: 'คำค้น เช่น "กาแฟ" "สว่าน" "ของใช้ในครัว"',
        },
        limit: {
          type: Type.NUMBER,
          description: 'จำนวนสินค้าสูงสุด (ค่าเริ่มต้น 5, สูงสุด 10)',
        },
      },
      required: ['query'],
    },
  },
  {
    name: 'get_product_details',
    description: 'ดูรายละเอียดสินค้าหนึ่งชิ้น รวมราคาปัจจุบันและจำนวนสต็อก ใช้เมื่อผู้ใช้สนใจสินค้าเฉพาะชิ้น',
    parameters: {
      type: Type.OBJECT,
      properties: {
        productId: { type: Type.STRING, description: 'รหัสสินค้า (UUID) จากผลการค้นหา' },
      },
      required: ['productId'],
    },
  },
  {
    name: 'get_recommendations',
    description:
      'แนะนำสินค้าที่เหมาะกับผู้ใช้ตามประวัติการซื้อ หรือสินค้ายอดนิยมสำหรับผู้ใช้ทั่วไป ใช้เมื่อผู้ใช้ขอคำแนะนำหรือไม่รู้จะซื้ออะไร',
    parameters: {
      type: Type.OBJECT,
      properties: {
        limit: { type: Type.NUMBER, description: 'จำนวนสินค้าแนะนำสูงสุด (ค่าเริ่มต้น 5)' },
      },
    },
  },
  {
    name: 'list_my_orders',
    description:
      'ดูประวัติคำสั่งซื้อของผู้ใช้ที่ล็อกอินอยู่ ใช้ตอบคำถามซัพพอร์ตเรื่องคำสั่งซื้อ ถ้ายังไม่ล็อกอินจะได้ข้อความให้ล็อกอินก่อน',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'propose_cart_items',
    description:
      'เสนอสินค้าให้ผู้ใช้เพิ่มลงตะกร้า โดยแสดงปุ่ม "เพิ่มลงตะกร้า" ให้กดเอง ระบบจะไม่เพิ่มให้อัตโนมัติ ใช้หลังผู้ใช้แสดงความสนใจจะซื้อ',
    parameters: {
      type: Type.OBJECT,
      properties: {
        items: {
          type: Type.ARRAY,
          description: 'รายการสินค้าที่ต้องการเสนอ',
          items: {
            type: Type.OBJECT,
            properties: {
              productId: { type: Type.STRING, description: 'รหัสสินค้า (UUID)' },
              quantity: { type: Type.NUMBER, description: 'จำนวนที่แนะนำ (ค่าเริ่มต้น 1)' },
            },
            required: ['productId'],
          },
        },
      },
      required: ['items'],
    },
  },
];
