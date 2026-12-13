import { Prisma, PrismaClient } from '@raingutters/database';
import type { TransformedDataset } from '../transformers/types.js';
import type { DestinationVerification } from './sqliteLoader.js';

export async function loadIntoPostgres(
  dataset: TransformedDataset,
): Promise<DestinationVerification> {
  const prisma = new PrismaClient();

  try {
    // 1. Branches
    for (const b of dataset.branches) {
      await prisma.branch.upsert({
        where: { id: b.id },
        update: {
          name: b.name,
          description: b.description,
          phone: b.phone,
          address: b.address,
          email: b.email,
          isActive: b.isActive,
        },
        create: {
          id: b.id,
          legacyId: b.legacyId,
          code: b.code,
          name: b.name,
          description: b.description,
          phone: b.phone,
          address: b.address,
          email: b.email,
          isActive: b.isActive,
          createdAt: new Date(b.createdAt),
        },
      });
    }

    // 2. AppSettings
    for (const s of dataset.appSettings) {
      await prisma.appSetting.upsert({
        where: { id: s.id },
        update: {
          tax1Type: s.tax1Type,
          tax1Value: s.tax1Value,
          tax2Type: s.tax2Type,
          tax2Value: s.tax2Value,
          paymentFeePercent: s.paymentFeePercent,
          deliveryBaseFee: s.deliveryBaseFee,
          deliveryExtraFee: s.deliveryExtraFee,
          deliveryOriginLat: s.deliveryOriginLat,
          deliveryOriginLng: s.deliveryOriginLng,
          defaultBranchId: s.defaultBranchId,
          onlinePaymentEnabled: s.onlinePaymentEnabled,
          stripeEnabled: s.stripeEnabled,
          paypalEnabled: s.paypalEnabled,
          authorizenetEnabled: s.authorizenetEnabled,
        },
        create: {
          id: s.id,
          legacyId: s.legacyId,
          singletonKey: s.singletonKey,
          tax1Type: s.tax1Type,
          tax1Value: s.tax1Value,
          tax2Type: s.tax2Type,
          tax2Value: s.tax2Value,
          paymentFeePercent: s.paymentFeePercent,
          deliveryBaseFee: s.deliveryBaseFee,
          deliveryExtraFee: s.deliveryExtraFee,
          deliveryOriginLat: s.deliveryOriginLat,
          deliveryOriginLng: s.deliveryOriginLng,
          defaultBranchId: s.defaultBranchId,
          onlinePaymentEnabled: s.onlinePaymentEnabled,
          stripeEnabled: s.stripeEnabled,
          paypalEnabled: s.paypalEnabled,
          authorizenetEnabled: s.authorizenetEnabled,
          createdAt: new Date(s.createdAt),
        },
      });
    }

    // 3. Categories
    for (const c of dataset.categories) {
      await prisma.category.upsert({
        where: { id: c.id },
        update: {
          name: c.name,
          slug: c.slug,
          bannerStorageKey: c.bannerStorageKey,
          description: c.description,
          sortOrder: c.sortOrder,
        },
        create: {
          id: c.id,
          legacyId: c.legacyId,
          name: c.name,
          slug: c.slug,
          bannerStorageKey: c.bannerStorageKey,
          description: c.description,
          sortOrder: c.sortOrder,
          createdAt: new Date(c.createdAt),
        },
      });
    }

    // 4. Products
    for (const p of dataset.products) {
      await prisma.product.upsert({
        where: { id: p.id },
        update: {
          categoryId: p.categoryId,
          legacyCategoryId: p.legacyCategoryId,
          productType: p.productType,
          name: p.name,
          slug: p.slug,
          isActive: p.isActive,
          basePrice: p.basePrice,
          description: p.description,
          sortOrder: p.sortOrder,
          isDecimal: p.isDecimal,
          isGutterFeet: p.isGutterFeet,
          copperRequest: p.copperRequest,
          metadata:
            p.metadata === null
              ? Prisma.JsonNull
              : (p.metadata as Prisma.InputJsonValue),
        },
        create: {
          id: p.id,
          legacyId: p.legacyId,
          categoryId: p.categoryId,
          legacyCategoryId: p.legacyCategoryId,
          sku: p.sku,
          productType: p.productType,
          name: p.name,
          slug: p.slug,
          isActive: p.isActive,
          basePrice: p.basePrice,
          description: p.description,
          sortOrder: p.sortOrder,
          isDecimal: p.isDecimal,
          isGutterFeet: p.isGutterFeet,
          copperRequest: p.copperRequest,
          metadata:
            p.metadata === null
              ? Prisma.JsonNull
              : (p.metadata as Prisma.InputJsonValue),
          createdAt: new Date(p.createdAt),
        },
      });
    }

    // 5. Attributes & AttributeValues
    for (const a of dataset.attributes) {
      await prisma.attribute.upsert({
        where: { id: a.id },
        update: { code: a.code, name: a.name },
        create: {
          id: a.id,
          legacyId: a.legacyId,
          code: a.code,
          name: a.name,
          createdAt: new Date(a.createdAt),
        },
      });
    }

    for (const av of dataset.attributeValues) {
      await prisma.attributeValue.upsert({
        where: { id: av.id },
        update: {
          attributeId: av.attributeId,
          name: av.name,
          defaultPriceDelta: av.defaultPriceDelta,
          extraTag: av.extraTag,
          sortOrder: av.sortOrder,
          isActive: av.isActive,
        },
        create: {
          id: av.id,
          legacyId: av.legacyId,
          attributeId: av.attributeId,
          name: av.name,
          defaultPriceDelta: av.defaultPriceDelta,
          extraTag: av.extraTag,
          sortOrder: av.sortOrder,
          isActive: av.isActive,
          createdAt: new Date(av.createdAt),
        },
      });
    }

    // 6. ProductAttributeValues
    for (const pav of dataset.productAttributeValues) {
      await prisma.productAttributeValue.upsert({
        where: { id: pav.id },
        update: { priceDelta: pav.priceDelta },
        create: {
          id: pav.id,
          legacyId: pav.legacyId,
          productId: pav.productId,
          attributeValueId: pav.attributeValueId,
          priceDelta: pav.priceDelta,
          createdAt: new Date(pav.createdAt),
        },
      });
    }

    // 7. Users
    for (const u of dataset.users) {
      await prisma.user.upsert({
        where: { id: u.id },
        update: {
          firstName: u.firstName,
          lastName: u.lastName,
          email: u.email,
          phone: u.phone,
          username: u.username,
          passwordHash: u.passwordHash,
          passwordAlgo: u.passwordAlgo,
          role: u.role,
          accountStatus: u.accountStatus,
          isPreferred: u.isPreferred,
          isSuspectedSpam: u.isSuspectedSpam,
          spamReason: u.spamReason,
          emailVerifiedAt: u.emailVerifiedAt
            ? new Date(u.emailVerifiedAt)
            : null,
        },
        create: {
          id: u.id,
          legacyUserId: u.legacyUserId,
          legacyCredentialId: u.legacyCredentialId,
          firstName: u.firstName,
          lastName: u.lastName,
          email: u.email,
          phone: u.phone,
          username: u.username,
          passwordHash: u.passwordHash,
          passwordAlgo: u.passwordAlgo,
          role: u.role,
          accountStatus: u.accountStatus,
          isPreferred: u.isPreferred,
          isSuspectedSpam: u.isSuspectedSpam,
          spamReason: u.spamReason,
          emailVerifiedAt: u.emailVerifiedAt
            ? new Date(u.emailVerifiedAt)
            : null,
          createdAt: new Date(u.createdAt),
        },
      });
    }

    // 8. ProductMedia
    for (const m of dataset.productMedia) {
      await prisma.productMedia.upsert({
        where: { id: m.id },
        update: {
          productId: m.productId,
          attributeValueId: m.attributeValueId,
          storageKey: m.storageKey,
          isFeatured: m.isFeatured,
          isOrphanedProduct: m.isOrphanedProduct,
          isOrphanedAttribute: m.isOrphanedAttribute,
        },
        create: {
          id: m.id,
          legacySource: m.legacySource,
          legacyId: m.legacyId,
          productId: m.productId,
          legacyProductId: m.legacyProductId,
          attributeValueId: m.attributeValueId,
          legacyAttributeValueId: m.legacyAttributeValueId,
          mediaKind: m.mediaKind,
          fileExt: m.fileExt,
          fileName: m.fileName,
          fileSizeBytes: m.fileSizeBytes,
          storageKey: m.storageKey,
          isFeatured: m.isFeatured,
          isOrphanedProduct: m.isOrphanedProduct,
          isOrphanedAttribute: m.isOrphanedAttribute,
          createdAt: new Date(m.createdAt),
        },
      });
    }

    // 9. StockItems & StockMovements
    for (const si of dataset.stockItems) {
      await prisma.stockItem.upsert({
        where: { id: si.id },
        update: {
          qtyOnHand: si.qtyOnHand,
          qtyOnRoad: si.qtyOnRoad,
          attributeValueIds: si.attributeValueIds,
          isOrphanedVariant: si.isOrphanedVariant,
        },
        create: {
          id: si.id,
          legacySource: si.legacySource,
          legacyId: si.legacyId,
          branchId: si.branchId,
          productId: si.productId,
          variantKey: si.variantKey,
          attributeValueIds: si.attributeValueIds,
          legacyAttributeValuesRaw: si.legacyAttributeValuesRaw,
          isOrphanedVariant: si.isOrphanedVariant,
          qtyOnHand: si.qtyOnHand,
          qtyOnRoad: si.qtyOnRoad,
          createdAt: new Date(si.createdAt),
        },
      });
    }

    for (const sm of dataset.stockMovements) {
      await prisma.stockMovement.upsert({
        where: { idempotencyKey: sm.idempotencyKey },
        update: {},
        create: {
          id: sm.id,
          stockItemId: sm.stockItemId,
          branchId: sm.branchId,
          productId: sm.productId,
          deltaQty: sm.deltaQty,
          balanceAfter: sm.balanceAfter,
          reason: sm.reason,
          referenceType: sm.referenceType,
          referenceId: sm.referenceId,
          notes: sm.notes,
          performedByUserId: sm.performedByUserId,
          idempotencyKey: sm.idempotencyKey,
          createdAt: new Date(sm.createdAt),
        },
      });
    }

    // 10. Orders & OrderItems
    for (const o of dataset.orders) {
      await prisma.order.upsert({
        where: { id: o.id },
        update: {
          estimateStatus: o.estimateStatus,
          paymentStatus: o.paymentStatus,
          branchId: o.branchId,
          subtotal: o.subtotal,
          taxAmount: o.taxAmount,
          deliveryFee: o.deliveryFee,
          paymentFee: o.paymentFee,
          grandTotal: o.grandTotal,
        },
        create: {
          id: o.id,
          legacyId: o.legacyId,
          documentNumber: o.documentNumber,
          clientTempCode: o.clientTempCode,
          documentType: o.documentType,
          estimateStatus: o.estimateStatus,
          paymentStatus: o.paymentStatus,
          isPreferredSale: o.isPreferredSale,
          customerId: o.customerId,
          legacyUserId: o.legacyUserId,
          createdByUserId: o.createdByUserId,
          branchId: o.branchId,
          legacyInventoryId: o.legacyInventoryId,
          billingCountry: o.billingCountry,
          billingFirstName: o.billingFirstName,
          billingLastName: o.billingLastName,
          billingAddress: o.billingAddress,
          billingAddress2: o.billingAddress2,
          billingCity: o.billingCity,
          billingState: o.billingState,
          billingPostcode: o.billingPostcode,
          billingEmail: o.billingEmail,
          billingPhone: o.billingPhone,
          shippingCountry: o.shippingCountry,
          shippingFirstName: o.shippingFirstName,
          shippingLastName: o.shippingLastName,
          shippingAddress: o.shippingAddress,
          shippingAddress2: o.shippingAddress2,
          shippingCity: o.shippingCity,
          shippingState: o.shippingState,
          shippingPostcode: o.shippingPostcode,
          shippingEmail: o.shippingEmail,
          shippingPhone: o.shippingPhone,
          differentShip: o.differentShip,
          pickupOnStore: o.pickupOnStore,
          checkoutNotes: o.checkoutNotes,
          subtotal: o.subtotal,
          taxAmount: o.taxAmount,
          taxCalcType: o.taxCalcType,
          taxRate: o.taxRate,
          taxTypeRaw: o.taxTypeRaw,
          deliveryFee: o.deliveryFee,
          paymentFee: o.paymentFee,
          grandTotal: o.grandTotal,
          paymentMethod: o.paymentMethod,
          paymentTxId: o.paymentTxId,
          scheduledDatetimeRaw: o.scheduledDatetimeRaw,
          scheduledDate: o.scheduledDate ? new Date(o.scheduledDate) : null,
          createdAt: new Date(o.createdAt),
        },
      });
    }

    for (const oi of dataset.orderItems) {
      await prisma.orderItem.upsert({
        where: { id: oi.id },
        update: {},
        create: {
          id: oi.id,
          legacyId: oi.legacyId,
          orderId: oi.orderId,
          productId: oi.productId,
          legacyProductId: oi.legacyProductId,
          quantity: oi.quantity,
          unitPrice: oi.unitPrice,
          lineTotal: oi.lineTotal,
          attributeValueIds: oi.attributeValueIds,
          productSnapshot: oi.productSnapshot as Prisma.InputJsonValue,
          createdAt: new Date(oi.createdAt),
        },
      });
    }

    // 11. Deliveries, DumpsterServices, Appointments, WorkerLocations
    for (const d of dataset.deliveries) {
      await prisma.delivery.upsert({
        where: { id: d.id },
        update: { status: d.status, assignedDriverId: d.assignedDriverId },
        create: {
          id: d.id,
          legacySource: d.legacySource,
          legacyId: d.legacyId,
          deliveryCategory: d.deliveryCategory,
          deliveryDate: new Date(`${d.deliveryDate}T00:00:00.000Z`),
          legacyDateRaw: d.legacyDateRaw,
          timeSlot: d.timeSlot,
          planType: d.planType,
          status: d.status,
          legacyStatusRaw: d.legacyStatusRaw,
          mapLocation: d.mapLocation,
          mapMarkerUrl: d.mapMarkerUrl,
          notes: d.notes,
          assignedDriverId: d.assignedDriverId,
          legacyUserId: d.legacyUserId,
          orderId: d.orderId,
          legacyOrderId: d.legacyOrderId,
          createdAt: new Date(d.createdAt),
        },
      });
    }

    for (const ds of dataset.dumpsterServices) {
      await prisma.dumpsterService.upsert({
        where: { id: ds.id },
        update: { paymentStatus: ds.paymentStatus },
        create: {
          id: ds.id,
          legacyId: ds.legacyId,
          serviceDate: ds.serviceDate
            ? new Date(`${ds.serviceDate}T00:00:00.000Z`)
            : null,
          address: ds.address,
          accountName: ds.accountName,
          contactName: ds.contactName,
          phone: ds.phone,
          email: ds.email,
          trailerServicePrice: ds.trailerServicePrice,
          baseTonsIncluded: ds.baseTonsIncluded,
          extraTonRate: ds.extraTonRate,
          totalTons: ds.totalTons,
          extraTons: ds.extraTons,
          totalAmount: ds.totalAmount,
          hasFeeIncluded: ds.hasFeeIncluded,
          paymentUrl: ds.paymentUrl,
          paymentStatus: ds.paymentStatus,
          paymentDueAt: ds.paymentDueAt ? new Date(ds.paymentDueAt) : null,
          legacyPaymentDueRaw: ds.legacyPaymentDueRaw,
          createdAt: new Date(ds.createdAt),
        },
      });
    }

    for (const ap of dataset.appointments) {
      await prisma.appointment.upsert({
        where: { id: ap.id },
        update: { status: ap.status },
        create: {
          id: ap.id,
          legacyId: ap.legacyId,
          assignedUserId: ap.assignedUserId,
          assignedUserEmail: ap.assignedUserEmail,
          subject: ap.subject,
          message: ap.message,
          customerName: ap.customerName,
          customerEmail: ap.customerEmail,
          startDate: new Date(ap.startDate),
          startHour: ap.startHour,
          endDate: ap.endDate ? new Date(ap.endDate) : null,
          notes: ap.notes,
          status: ap.status,
          legacyStatusRaw: ap.legacyStatusRaw,
          createdAt: new Date(ap.createdAt),
        },
      });
    }

    for (const wl of dataset.workerLocations) {
      await prisma.workerLocation.upsert({
        where: { id: wl.id },
        update: { latitude: wl.latitude, longitude: wl.longitude },
        create: {
          id: wl.id,
          legacyId: wl.legacyId,
          userId: wl.userId,
          legacyUserId: wl.legacyUserId,
          latitude: wl.latitude,
          longitude: wl.longitude,
          recordedAt: new Date(wl.recordedAt),
          createdAt: new Date(wl.createdAt),
        },
      });
    }

    // Reconcile from PostgreSQL directly
    const [
      branches,
      app_settings,
      categories,
      products,
      attributes,
      attribute_values,
      product_attribute_values,
      users,
      product_media,
      stock_items,
      stock_movements,
      orders,
      order_items,
      deliveries,
      dumpster_services,
      appointments,
      worker_locations,
      orderAgg,
      dumpsterAgg,
    ] = await Promise.all([
      prisma.branch.count(),
      prisma.appSetting.count(),
      prisma.category.count(),
      prisma.product.count(),
      prisma.attribute.count(),
      prisma.attributeValue.count(),
      prisma.productAttributeValue.count(),
      prisma.user.count(),
      prisma.productMedia.count(),
      prisma.stockItem.count(),
      prisma.stockMovement.count(),
      prisma.order.count(),
      prisma.orderItem.count(),
      prisma.delivery.count(),
      prisma.dumpsterService.count(),
      prisma.appointment.count(),
      prisma.workerLocation.count(),
      prisma.order.aggregate({
        _sum: {
          subtotal: true,
          grandTotal: true,
          taxAmount: true,
          deliveryFee: true,
        },
      }),
      prisma.dumpsterService.aggregate({
        _sum: { totalAmount: true },
      }),
    ]);

    return {
      engine: 'postgres',
      counts: {
        branches,
        app_settings,
        categories,
        products,
        attributes,
        attribute_values,
        product_attribute_values,
        users,
        product_media,
        stock_items,
        stock_movements,
        orders,
        order_items,
        deliveries,
        dumpster_services,
        appointments,
        worker_locations,
      },
      financialCents: {
        ordersSubtotalCents: Math.round(
          Number(orderAgg._sum.subtotal ?? 0) * 100,
        ),
        ordersGrandTotalCents: Math.round(
          Number(orderAgg._sum.grandTotal ?? 0) * 100,
        ),
        ordersTaxCents: Math.round(Number(orderAgg._sum.taxAmount ?? 0) * 100),
        ordersDeliveryCents: Math.round(
          Number(orderAgg._sum.deliveryFee ?? 0) * 100,
        ),
        dumpsterTotalAmountCents: Math.round(
          Number(dumpsterAgg._sum.totalAmount ?? 0) * 100,
        ),
      },
      foreignKeyViolations: 0,
    };
  } finally {
    await prisma.$disconnect();
  }
}
