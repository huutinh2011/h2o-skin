import mongoose from 'mongoose';
import { models } from '../models/index.js';

const uri = process.env.MONGO_URI ?? 'mongodb://127.0.0.1:27017/dermacare';

type CatalogItem = {
  code: string;
  name: string;
  ingredients: string[];
  skinTypes: string[];
  cost: number;
  warning?: string;
};

const families: Array<{
  category: string;
  sizes: Array<{ label: string; unit: string; factor: number }>;
  items: CatalogItem[];
}> = [
  {
    category: 'Làm sạch da',
    sizes: [
      { label: '50ml', unit: 'chai', factor: 0.48 }, { label: '100ml', unit: 'chai', factor: 0.72 },
      { label: '150ml', unit: 'chai', factor: 1 }, { label: '200ml', unit: 'chai', factor: 1.28 },
      { label: '400ml', unit: 'chai', factor: 1.9 }
    ],
    items: [
      { code: 'CLN-GENTLE', name: 'Sữa rửa mặt dịu nhẹ', ingredients: ['chất làm sạch dịu nhẹ'], skinTypes: ['mọi loại da'], cost: 65000 },
      { code: 'CLN-OILY', name: 'Gel rửa mặt cho da dầu', ingredients: ['chất làm sạch dịu nhẹ'], skinTypes: ['da dầu','da hỗn hợp'], cost: 72000 },
      { code: 'CLN-SENSITIVE', name: 'Sữa rửa mặt cho da nhạy cảm', ingredients: ['chất làm sạch dịu nhẹ'], skinTypes: ['da nhạy cảm'], cost: 78000 },
      { code: 'CLN-ACNE', name: 'Gel làm sạch da mụn', ingredients: ['Salicylic Acid'], skinTypes: ['da dầu','da mụn'], cost: 85000, warning: 'Ngừng dùng nếu kích ứng; theo hướng dẫn chuyên môn.' },
      { code: 'CLN-MICELLAR', name: 'Nước làm sạch micellar', ingredients: ['micellar'], skinTypes: ['mọi loại da'], cost: 90000 }
    ]
  },
  {
    category: 'Dưỡng ẩm & phục hồi',
    sizes: [
      { label: '15g', unit: 'tuýp', factor: 0.52 }, { label: '30g', unit: 'tuýp', factor: 0.78 },
      { label: '50g', unit: 'tuýp', factor: 1 }, { label: '100g', unit: 'tuýp', factor: 1.55 },
      { label: '200g', unit: 'hũ', factor: 2.45 }
    ],
    items: [
      { code: 'MOI-CERAMIDE', name: 'Kem dưỡng ẩm ceramide', ingredients: ['Ceramide'], skinTypes: ['da khô','da nhạy cảm'], cost: 145000 },
      { code: 'MOI-PANTHENOL', name: 'Kem phục hồi panthenol', ingredients: ['Panthenol'], skinTypes: ['mọi loại da'], cost: 135000 },
      { code: 'MOI-CICA', name: 'Kem dưỡng rau má', ingredients: ['Centella Asiatica'], skinTypes: ['da nhạy cảm'], cost: 118000 },
      { code: 'MOI-UREA', name: 'Kem dưỡng ẩm urea', ingredients: ['Urea'], skinTypes: ['da khô'], cost: 105000, warning: 'Tránh vùng da tổn thương nếu có chỉ định khác.' },
      { code: 'MOI-BARRIER', name: 'Kem khóa ẩm phục hồi hàng rào da', ingredients: ['Ceramide','cholesterol'], skinTypes: ['da khô','da nhạy cảm'], cost: 165000 }
    ]
  },
  {
    category: 'Chống nắng',
    sizes: [
      { label: '10ml', unit: 'tuýp', factor: 0.4 }, { label: '30ml', unit: 'tuýp', factor: 0.72 },
      { label: '50ml', unit: 'tuýp', factor: 1 }, { label: '70ml', unit: 'tuýp', factor: 1.3 },
      { label: '100ml', unit: 'tuýp', factor: 1.75 }
    ],
    items: [
      { code: 'SUN-MINERAL', name: 'Kem chống nắng khoáng phổ rộng', ingredients: ['Zinc Oxide'], skinTypes: ['da nhạy cảm','mọi loại da'], cost: 195000 },
      { code: 'SUN-FLUID', name: 'Chống nắng dạng fluid', ingredients: ['UV filters'], skinTypes: ['da dầu','da hỗn hợp'], cost: 180000 },
      { code: 'SUN-CREAM', name: 'Chống nắng dạng cream', ingredients: ['UV filters'], skinTypes: ['da thường','da khô'], cost: 175000 },
      { code: 'SUN-TINTED', name: 'Chống nắng có màu', ingredients: ['UV filters','iron oxides'], skinTypes: ['mọi loại da'], cost: 215000 },
      { code: 'SUN-POSTPROC', name: 'Chống nắng cho da sau thủ thuật', ingredients: ['UV filters'], skinTypes: ['da nhạy cảm'], cost: 225000, warning: 'Chỉ dùng khi được chuyên môn cho phép sau thủ thuật.' }
    ]
  },
  {
    category: 'Serum & hoạt chất chăm sóc da',
    sizes: [
      { label: '10ml', unit: 'lọ', factor: 0.52 }, { label: '15ml', unit: 'lọ', factor: 0.72 },
      { label: '20ml', unit: 'lọ', factor: 0.9 }, { label: '30ml', unit: 'lọ', factor: 1 },
      { label: '50ml', unit: 'lọ', factor: 1.55 }
    ],
    items: [
      { code: 'SER-NIACINAMIDE', name: 'Serum Niacinamide', ingredients: ['Niacinamide'], skinTypes: ['da dầu','da hỗn hợp'], cost: 155000 },
      { code: 'SER-VITC', name: 'Serum Vitamin C', ingredients: ['Vitamin C'], skinTypes: ['da thường'], cost: 220000 },
      { code: 'SER-HYALURONIC', name: 'Serum Hyaluronic Acid', ingredients: ['Hyaluronic Acid'], skinTypes: ['mọi loại da'], cost: 150000 },
      { code: 'SER-RETINOL', name: 'Serum retinol nồng độ thấp', ingredients: ['Retinol'], skinTypes: ['da thường'], cost: 235000, warning: 'Có nguy cơ kích ứng; cần tư vấn chuyên môn và kiểm tra chống chỉ định.' },
      { code: 'SER-AZELAIC', name: 'Serum Azelaic Acid', ingredients: ['Azelaic Acid'], skinTypes: ['da dầu','da hỗn hợp'], cost: 195000, warning: 'Ngừng dùng nếu kích ứng; dùng theo hướng dẫn chuyên môn.' }
    ]
  },
  {
    category: 'Chế phẩm bôi da',
    sizes: [
      { label: '5g', unit: 'tuýp', factor: 0.55 }, { label: '10g', unit: 'tuýp', factor: 0.78 },
      { label: '15g', unit: 'tuýp', factor: 1 }, { label: '20g', unit: 'tuýp', factor: 1.25 },
      { label: '30g', unit: 'tuýp', factor: 1.7 }
    ],
    items: [
      { code: 'TOP-BPO', name: 'Benzoyl Peroxide dạng bôi', ingredients: ['Benzoyl Peroxide'], skinTypes: ['da mụn'], cost: 65000, warning: 'Thuốc/chế phẩm hoạt tính; dùng theo hướng dẫn chuyên môn.' },
      { code: 'TOP-ADAPALENE', name: 'Adapalene dạng bôi', ingredients: ['Adapalene'], skinTypes: ['da mụn'], cost: 85000, warning: 'Thuốc kê đơn/hoạt chất điều trị; cần bác sĩ chỉ định.' },
      { code: 'TOP-AZELAIC', name: 'Azelaic Acid dạng bôi', ingredients: ['Azelaic Acid'], skinTypes: ['da mụn','da không đều màu'], cost: 78000, warning: 'Dùng theo hướng dẫn chuyên môn.' },
      { code: 'TOP-CLOTRIMAZOLE', name: 'Clotrimazole dạng bôi', ingredients: ['Clotrimazole'], skinTypes: ['theo chỉ định'], cost: 42000, warning: 'Thuốc; cần xác nhận chỉ định và quy định bán/cấp phát.' },
      { code: 'TOP-KETOCONAZOLE', name: 'Ketoconazole dạng bôi', ingredients: ['Ketoconazole'], skinTypes: ['theo chỉ định'], cost: 52000, warning: 'Thuốc; cần xác nhận chỉ định và quy định bán/cấp phát.' }
    ]
  },
  {
    category: 'Dầu gội & chăm sóc da đầu',
    sizes: [
      { label: '50ml', unit: 'chai', factor: 0.5 }, { label: '100ml', unit: 'chai', factor: 0.72 },
      { label: '120ml', unit: 'chai', factor: 0.86 }, { label: '200ml', unit: 'chai', factor: 1 },
      { label: '400ml', unit: 'chai', factor: 1.72 }
    ],
    items: [
      { code: 'HAIR-GENTLE', name: 'Dầu gội dịu nhẹ cho da đầu nhạy cảm', ingredients: ['chất làm sạch dịu nhẹ'], skinTypes: ['da đầu nhạy cảm'], cost: 110000 },
      { code: 'HAIR-KETO', name: 'Dầu gội Ketoconazole', ingredients: ['Ketoconazole'], skinTypes: ['theo chỉ định'], cost: 95000, warning: 'Chế phẩm điều trị; dùng theo hướng dẫn chuyên môn.' },
      { code: 'HAIR-ZINC', name: 'Dầu gội Zinc Pyrithione', ingredients: ['Zinc Pyrithione'], skinTypes: ['da đầu dầu'], cost: 98000 },
      { code: 'HAIR-SELENIUM', name: 'Dầu gội Selenium Sulfide', ingredients: ['Selenium Sulfide'], skinTypes: ['theo chỉ định'], cost: 102000, warning: 'Dùng theo hướng dẫn trên nhãn và chuyên môn.' },
      { code: 'HAIR-SCALP', name: 'Dung dịch chăm sóc da đầu', ingredients: ['Panthenol'], skinTypes: ['mọi loại da đầu'], cost: 125000 }
    ]
  },
  {
    category: 'Thuốc uống da liễu',
    sizes: [
      { label: '10 viên', unit: 'vỉ/hộp', factor: 0.52 }, { label: '20 viên', unit: 'vỉ/hộp', factor: 0.78 },
      { label: '30 viên', unit: 'hộp', factor: 1 }, { label: '60 viên', unit: 'hộp', factor: 1.72 },
      { label: '100 viên', unit: 'hộp', factor: 2.5 }
    ],
    items: [
      { code: 'ORAL-CETIRIZINE', name: 'Cetirizine', ingredients: ['Cetirizine'], skinTypes: ['theo chỉ định'], cost: 30000, warning: 'Thuốc; cấp phát theo đơn và quy định hiện hành.' },
      { code: 'ORAL-LORATADINE', name: 'Loratadine', ingredients: ['Loratadine'], skinTypes: ['theo chỉ định'], cost: 28000, warning: 'Thuốc; cấp phát theo đơn và quy định hiện hành.' },
      { code: 'ORAL-FEXOFENADINE', name: 'Fexofenadine', ingredients: ['Fexofenadine'], skinTypes: ['theo chỉ định'], cost: 48000, warning: 'Thuốc; cấp phát theo đơn và quy định hiện hành.' },
      { code: 'ORAL-FLUCONAZOLE', name: 'Fluconazole', ingredients: ['Fluconazole'], skinTypes: ['theo chỉ định'], cost: 60000, warning: 'Thuốc kê đơn; bác sĩ quyết định chỉ định và liều dùng.' },
      { code: 'ORAL-TERBINAFINE', name: 'Terbinafine', ingredients: ['Terbinafine'], skinTypes: ['theo chỉ định'], cost: 72000, warning: 'Thuốc kê đơn; bác sĩ quyết định chỉ định và liều dùng.' }
    ]
  },
  {
    category: 'Vật tư tiêu hao & chăm sóc thủ thuật',
    sizes: [
      { label: '1 chiếc', unit: 'chiếc', factor: 0.18 }, { label: '5 chiếc', unit: 'gói', factor: 0.4 },
      { label: '10 chiếc', unit: 'gói', factor: 0.68 }, { label: '50 chiếc', unit: 'gói', factor: 1.8 },
      { label: '100 chiếc', unit: 'hộp', factor: 3.2 }
    ],
    items: [
      { code: 'SUP-GAUZE', name: 'Gạc y tế vô khuẩn', ingredients: [], skinTypes: [], cost: 12000 },
      { code: 'SUP-SALINE', name: 'Nước muối sinh lý vô khuẩn', ingredients: ['NaCl 0.9%'], skinTypes: [], cost: 10000 },
      { code: 'SUP-GLOVE', name: 'Găng khám nitrile', ingredients: [], skinTypes: [], cost: 18000 },
      { code: 'SUP-SYRINGE', name: 'Bơm tiêm dùng một lần', ingredients: [], skinTypes: [], cost: 9000 },
      { code: 'SUP-NEEDLE', name: 'Kim tiêm vô khuẩn dùng một lần', ingredients: [], skinTypes: [], cost: 8500 }
    ]
  }
];

const services = [
  ['DI-001','Khám da liễu tổng quát','benh-ly',30,250000,'Bác sĩ thăm khám, ghi nhận tình trạng da và tư vấn hướng xử trí phù hợp.'],
  ['DI-002','Tái khám da liễu','benh-ly',20,180000,'Theo dõi tiến triển và điều chỉnh kế hoạch chăm sóc cùng bác sĩ.'],
  ['DI-003','Tư vấn và chăm sóc mụn','benh-ly',40,350000,'Đánh giá tình trạng mụn và hướng dẫn chăm sóc da cá nhân hóa.'],
  ['DI-004','Khám viêm da cơ địa','benh-ly',30,300000,'Khám và tư vấn chăm sóc cho tình trạng viêm da, ngứa, khô da.'],
  ['DI-005','Khám viêm da tiếp xúc','benh-ly',30,300000,'Đánh giá da kích ứng/viêm và rà soát yếu tố tiếp xúc.'],
  ['DI-006','Khám nấm da','benh-ly',30,300000,'Thăm khám tổn thương da nghi nấm và tư vấn xét nghiệm khi cần.'],
  ['DI-007','Khám vảy nến','benh-ly',30,350000,'Đánh giá tổn thương, mức độ ảnh hưởng và kế hoạch theo dõi.'],
  ['DI-008','Khám rụng tóc và da đầu','benh-ly',30,300000,'Đánh giá tóc, da đầu và tư vấn bước kiểm tra phù hợp.'],
  ['DI-009','Khám mề đay / dị ứng da','benh-ly',30,300000,'Ghi nhận triệu chứng, yếu tố khởi phát và hướng theo dõi.'],
  ['DI-010','Khám zona và phát ban','benh-ly',30,350000,'Thăm khám phát ban, đánh giá dấu hiệu cần xử trí sớm.'],
  ['BE-001','Chăm sóc da mụn chuyên sâu','tham-my',60,900000,'Quy trình chăm sóc da tại phòng khám sau khi được chuyên viên đánh giá.'],
  ['BE-002','Làm sạch da chuyên sâu','tham-my',60,700000,'Chăm sóc và làm sạch da theo tình trạng da hiện tại.'],
  ['BE-003','Peel da nông','tham-my',45,1200000,'Dịch vụ peel được tư vấn và lựa chọn theo chỉ định, tình trạng da.'],
  ['BE-004','Peel hỗ trợ da mụn','tham-my',45,1400000,'Đánh giá da trước khi thực hiện; kết quả tùy cơ địa và chăm sóc.'],
  ['BE-005','Laser sắc tố vùng nhỏ','tham-my',45,1800000,'Tư vấn chỉ định, chống chỉ định và vùng điều trị trước thực hiện.'],
  ['BE-006','Laser sắc tố vùng mặt','tham-my',60,3500000,'Liệu trình thiết bị theo chỉ định; cần tư vấn và chống nắng sau chăm sóc.'],
  ['BE-007','Laser hỗ trợ cải thiện sẹo','tham-my',60,2800000,'Bác sĩ đánh giá loại sẹo và khả năng đáp ứng trước liệu trình.'],
  ['BE-008','Điều trị hỗ trợ đỏ da bằng thiết bị','tham-my',45,1800000,'Đánh giá nguyên nhân đỏ da trước khi lựa chọn công nghệ phù hợp.'],
  ['BE-009','Chăm sóc phục hồi sau thủ thuật','tham-my',45,850000,'Chăm sóc hỗ trợ hàng rào da theo hướng dẫn của bác sĩ.'],
  ['BE-010','Điện di dưỡng chất','tham-my',45,950000,'Dịch vụ chăm sóc da; hoạt chất dùng sẽ được tư vấn trước thực hiện.'],
  ['BE-011','Tư vấn trẻ hóa da','tham-my',30,300000,'Tư vấn lựa chọn phương án chăm sóc phù hợp với mục tiêu và tình trạng da.'],
  ['BE-012','Tư vấn liệu trình mesotherapy','tham-my',30,300000,'Bác sĩ tư vấn chỉ định, thành phần, rủi ro và lựa chọn thay thế nếu phù hợp.'],
  ['PR-001','Soi da và đánh giá tổn thương','thu-thuat',20,250000,'Ghi nhận hình ảnh/đặc điểm da phục vụ trao đổi với bác sĩ.'],
  ['PR-002','Sinh thiết da','thu-thuat',45,1500000,'Thực hiện khi có chỉ định y khoa và tư vấn quy trình trước thủ thuật.'],
  ['PR-003','Đốt tổn thương da lành tính','thu-thuat',30,900000,'Chỉ thực hiện sau khi bác sĩ đánh giá và xác nhận chỉ định phù hợp.'],
  ['PR-004','Tiểu phẫu nốt ruồi','thu-thuat',45,1800000,'Bác sĩ thăm khám, giải thích phương án và chăm sóc sau thủ thuật.'],
  ['PR-005','Điều trị mụn cóc bằng thủ thuật','thu-thuat',30,800000,'Tư vấn phương án xử trí theo vị trí, kích thước và đánh giá chuyên môn.'],
  ['PR-006','Lấy nhân mụn theo chỉ định','thu-thuat',45,500000,'Thực hiện trong điều kiện vệ sinh phù hợp sau khi đánh giá da.'],
  ['PR-007','Thay băng và chăm sóc vết thương da','thu-thuat',20,250000,'Chăm sóc vết thương và hướng dẫn theo dõi dấu hiệu bất thường.'],
  ['PR-008','Cắt chỉ / tái kiểm tra vết thương','thu-thuat',20,200000,'Kiểm tra tình trạng liền thương và chăm sóc theo hướng dẫn bác sĩ.']
] as const;

function roundedPrice(value: number) {
  return Math.round(value / 1000) * 1000;
}

async function main() {
  await mongoose.connect(uri);
  const branches = await models.Branch.find({});
  if (!branches.length) throw new Error('No branches found. Seed or create branches before loading the H2O Skin catalog.');

  for (const branch of branches) {
    const oldName = branch.name.replace(/^(DermaCare|H20 Skin|H2O Skin)\s*/i, '').trim();
    branch.name = oldName ? `H2O Skin ${oldName}` : 'H2O Skin';
    await branch.save();
  }

  const categoryIds = new Map<string, mongoose.Types.ObjectId>();
  for (const [name, slug] of [['Da liễu bệnh lý','benh-ly'],['Da liễu thẩm mỹ','tham-my'],['Thủ thuật / tiểu phẫu','thu-thuat']] as const) {
    const category = await models.ServiceCategory.findOneAndUpdate(
      { slug },
      { $set: { name } },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
    categoryIds.set(slug, category._id);
  }

  let productCount = 0;
  for (const [familyIndex, family] of families.entries()) {
    for (const [itemIndex, item] of family.items.entries()) {
      for (const [sizeIndex, size] of family.sizes.entries()) {
        const code = `H2O-${String(familyIndex + 1).padStart(2, '0')}-${String(itemIndex + 1).padStart(2, '0')}-${String(sizeIndex + 1).padStart(2, '0')}`;
        const purchasePrice = roundedPrice(item.cost * size.factor);
        const sellingPrice = roundedPrice(purchasePrice * 1.32);
        await models.Product.updateOne(
          { code },
          { $setOnInsert: {
            code,
            name: `${item.name} — ${size.label}`,
            inventoryCategory: family.category,
            activeIngredients: item.ingredients,
            skinTypes: item.skinTypes,
            volume: size.label,
            unit: size.unit,
            purchasePrice,
            sellingPrice,
            taxRatePct: 0,
            priceBasis: 'estimate',
            branches: branches.map((branch) => ({ branchId: branch._id, quantity: 0, reorderLevel: 0 })),
            irritationWarnings: [
              ...(item.warning ? [item.warning] : []),
              'Mặt hàng gợi ý; cần xác minh nhãn, nguồn cung, số đăng ký và quy định trước khi kinh doanh.'
            ]
          } },
          { upsert: true }
        );
        productCount++;
      }
    }
  }

  for (const [index, [code, name, categorySlug, durationMin, referencePrice, description]] of services.entries()) {
    await models.Service.updateOne(
      { code: `H2O-${code}` },
      { $setOnInsert: {
        code: `H2O-${code}`,
        name,
        categoryId: categoryIds.get(categorySlug),
        durationMin,
        referencePrice,
        priceIsEstimate: true,
        description: `${description} Giá hiển thị chỉ tham khảo (${String(index + 1).padStart(2, '0')}/30), cần H2O Skin xác nhận.`,
        branchIds: branches.map((branch) => branch._id),
        active: true
      } },
      { upsert: true }
    );
  }

  console.log(`H2O Skin catalog seeded: ${productCount} suggested SKUs, ${services.length} suggested services, ${branches.length} branches. Existing clinic records were not deleted.`);
  await mongoose.disconnect();
}

main().catch(async (error) => {
  console.error(error);
  await mongoose.disconnect();
  process.exitCode = 1;
});
