type Step = [title: string, detail: string];
type Guide = {
  summary: string;
  steps: [Step, Step, Step];
  destination: string;
  warning?: { title: string; detail: string };
  // IDs in agentic-rag/data/waste_guides.json, checked by tests/wasteHandling.test.mjs.
  sources: readonly string[];
};

export const LABEL_VI = {
  Electronics: "Điện tử", biological: "Hữu cơ", cardboard: "Bìa carton", clothes: "Quần áo",
  glass: "Thủy tinh", metal: "Kim loại", paper: "Giấy", plastic: "Nhựa", shoes: "Giày dép", trash: "Khác",
} satisfies Record<string, string>;

type WasteClass = keyof typeof LABEL_VI;

const guides: Record<WasteClass, Guide> = {
  paper: {
    summary: "Tách giấy sạch, khô khỏi giấy đã dùng hoặc có lớp phủ.",
    steps: [
      ["Bỏ phần không phải giấy", "Gỡ bìa nhựa hoặc lò xo. Với ghim nhỏ, hỏi nơi nhận xem có cần tháo không."],
      ["Để riêng giấy bẩn", "Không gom khăn giấy đã dùng hay giấy dính thức ăn chung với giấy sạch."],
      ["Kiểm tra hộp và giấy có lớp phủ", "Hỏi nơi thu gom trước khi bỏ hộp sữa nhiều lớp hoặc giấy phủ sáp vào nhóm giấy."],
    ],
    destination: "Giấy sạch, khô → Thu gom giấy tái chế",
    sources: ["stapled-office-paper", "spiral-notebook-binding", "used-tissues", "paper-takeout-food-residue", "drink-carton-multilayer", "wax-and-parchment-paper"],
  },
  cardboard: {
    summary: "Ưu tiên thu gom bìa sạch, không dính thức ăn.",
    steps: [
      ["Lấy hết đồ trong thùng", "Tách túi, xốp và vật liệu chèn khỏi bìa carton."],
      ["Gỡ băng keo, ép phẳng", "Gập thùng để dễ xếp. Giữ bìa khô trước khi bàn giao."],
      ["Để riêng bìa dính thức ăn", "Nếu còn bám nhiều cặn hoặc dầu, hỏi nơi thu gom trước khi gộp với bìa sạch."],
    ],
    destination: "Carton sạch, khô → Thu gom giấy và bìa",
    sources: ["paper-cardboard-preparation", "cereal-cardboard-outer-box", "shipping-box-tape", "paper-takeout-food-residue"],
  },
  plastic: {
    summary: "Chai, hộp nhựa cứng và màng nhựa không nhất thiết cùng một luồng.",
    steps: [
      ["Làm rỗng chai hoặc hộp", "Với chai nước, tháo nắp, đổ hết nước rồi thu gọn chai."],
      ["Loại cặn thức ăn", "Nếu điểm thu gom nhận loại hộp đó, gạt sạch cặn trước khi giao."],
      ["Hỏi nơi nhận nhựa mềm", "Để riêng túi ni lông, màng bọc và gói nhiều lớp; không gộp mặc định với chai cứng."],
    ],
    destination: "Nhựa được điểm thu gom nhận → Tái chế",
    sources: ["plastic-bottle-preparation", "plastic-food-container-residue", "plastic-bags-film", "single-serving-condiment-sachets", "metallized-crisp-wrapper"],
  },
  metal: {
    summary: "Tách lon, xoong nồi khỏi bình xịt và bình gas.",
    steps: [
      ["Đổ hết chất còn trong lon", "Lấy hết đồ ăn thừa trong xoong nồi. Hỏi nơi nhận trước khi ép dẹt lon."],
      ["Để riêng món có cạnh sắc", "Xếp riêng để tránh gây thương tích khi bàn giao."],
      ["Gom lon và đồ kim loại sạch", "Để ráo trước khi giao cho bên thu mua hoặc đơn vị tái chế."],
    ],
    warning: { title: "Bình gas và bình xịt", detail: "Để riêng bình gas mini và bình xịt còn chất bên trong. Hỏi điểm thu gom phù hợp; không ép dẹt." },
    destination: "Lon và kim loại thông thường → Đơn vị thu gom tái chế",
    sources: ["metal-beverage-cans", "metal-kitchenware", "crushing-aluminum-cans", "mini-gas-canister", "full-aerosol-cans"],
  },
  glass: {
    summary: "Tách chai lọ nguyên khỏi mảnh vỡ, gương và đồ gốm.",
    steps: [
      ["Tháo nắp, làm rỗng chai lọ", "Rửa sạch nếu còn bẩn và xếp chắc để tránh va chạm."],
      ["Không trộn các loại khác", "Gương, gốm và đồ sứ không bỏ chung với chai lọ thủy tinh."],
      ["Gom chai lọ nguyên", "Để ráo và bàn giao cho điểm nhận thủy tinh."],
    ],
    warning: { title: "Nếu thủy tinh bị vỡ", detail: "Cho mảnh vỡ vào hộp cứng có nắp, ghi “Mảnh thủy tinh”. Để riêng, không bỏ lẫn với chai lọ nguyên." },
    destination: "Chai, lọ nguyên → Điểm nhận thủy tinh",
    sources: ["glass-bottles-and-jars", "broken-glass-shards", "mirrors-separate-from-bottles", "glass-ceramic-distinction"],
  },
  biological: {
    summary: "Thu gom thức ăn thừa riêng; không phải phần nào cũng phù hợp để ủ tại nhà.",
    steps: [
      ["Tách thức ăn thừa khỏi bao bì", "Không để túi và hộp lẫn vào phần hữu cơ."],
      ["Đựng kín chờ thu gom", "Dùng vật chứa kín để hạn chế nước rỉ và mùi."],
      ["Nếu ủ tại nhà, chọn nguyên liệu phù hợp", "Vỏ rau củ có thể ủ cùng vật liệu khô. Tránh bỏ thịt, cá và xương vào đống ủ tại nhà."],
    ],
    destination: "Thức ăn thừa, vỏ rau củ → Thu gom hữu cơ",
    sources: ["food-waste-sealed", "vegetable-peels-compost", "meat-fish-compost", "da-nang-thang-truong-household-sorting"],
  },
  Electronics: {
    summary: "Giữ nguyên thiết bị và giao qua kênh tiếp nhận đồ điện tử.",
    steps: [
      ["Tắt nguồn, giữ nguyên thiết bị", "Không tháo linh kiện hoặc cạy pin gắn liền."],
      ["Xóa dữ liệu cá nhân", "Kiểm tra điện thoại và máy tính trước khi bàn giao."],
      ["Chọn kênh tiếp nhận", "Hỏi nơi bán hoặc điểm thu hồi có nhận loại thiết bị này không."],
    ],
    warning: { title: "Pin phồng hoặc hỏng", detail: "Không cạy, chọc hoặc bỏ vào rác sinh hoạt. Hỏi nhà sản xuất hoặc điểm thu gom chuyên dụng." },
    destination: "Đồ điện tử → Kênh thu hồi chuyên dụng",
    sources: ["small-electronics-intact", "large-appliances-intact", "sealed-device-battery", "damaged-lithium-battery", "electronics-personal-data", "electronics-takeback-channel"],
  },
  clothes: {
    summary: "Ưu tiên dùng lại quần áo còn sạch và còn sử dụng được.",
    steps: [
      ["Kiểm tra tình trạng", "Để riêng quần áo còn dùng được."],
      ["Gấp gọn đồ sạch", "Giữ sạch, khô trước khi cho tặng hoặc chuyển giao."],
      ["Không gộp vải dính hóa chất", "Giẻ dính dầu công nghiệp để riêng và hỏi đơn vị thu gom phù hợp."],
    ],
    destination: "Quần áo sạch, còn tốt → Tái sử dụng hoặc cho tặng",
    sources: ["reusable-clothes", "curtains-bednets-reuse", "chemical-contaminated-rags"],
  },
  shoes: {
    summary: "Giày còn sử dụng được nên ưu tiên chuyển cho người dùng lại.",
    steps: [
      ["Kiểm tra giày còn dùng được không", "Giữ đôi còn tốt để cho tặng hoặc bán lại."],
      ["Làm sạch, để khô", "Gom theo đôi trước khi bàn giao."],
      ["Để riêng đôi hỏng", "Hỏi nơi có nhận giày cũ; nếu không có kênh nhận, phân vào rác sinh hoạt còn lại."],
    ],
    destination: "Giày sạch, còn tốt → Tái sử dụng hoặc cho tặng",
    sources: ["shoes-and-bags-donation", "da-nang-thang-truong-household-sorting"],
  },
  trash: {
    summary: "Kiểm tra lại trước khi cho vào nhóm rác còn lại.",
    steps: [
      ["Kiểm tra trước khi bỏ", "Tách đồ còn dùng được và thứ đã có nhóm thu gom riêng."],
      ["Gói gọn đồ đã dùng", "Khăn ướt, tã và bỉm đã dùng để trong bao phù hợp, buộc kín."],
      ["Giao đúng nơi, đúng giờ", "Theo hướng dẫn tại khu vực của bạn; đồ cồng kềnh hỏi kênh thu gom riêng."],
    ],
    warning: { title: "Không bỏ chung chất thải nguy hại", detail: "Để riêng pin, đồ điện tử, bình gas mini và hóa chất còn dư. Hỏi nơi tiếp nhận phù hợp." },
    destination: "Rác còn lại → Thu gom rác sinh hoạt theo địa phương",
    sources: ["small-electronics-intact", "damaged-lithium-battery", "mini-gas-canister", "used-wet-wipes", "used-diapers", "da-nang-thang-truong-household-sorting", "bulky-staging-or-authorized-pickup"],
  },
};

function isWasteClass(label: string): label is WasteClass {
  return Object.prototype.hasOwnProperty.call(guides, label);
}

export function guideFor(label: string): Guide {
  return guides[isWasteClass(label) ? label : "trash"];
}

export function labelFor(label: string): string {
  return isWasteClass(label) ? LABEL_VI[label] : LABEL_VI.trash;
}
