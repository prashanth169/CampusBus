const College = require('../models/College');
const User = require('../models/User');
const Student = require('../models/Student');
const Driver = require('../models/Driver');
const Bus = require('../models/Bus');
const Route = require('../models/Route');
const RouteStop = require('../models/RouteStop');
const Stop = require('../models/Stop');
const { calculateRoadRoute } = require('../services/routingService');

// Verified against OpenStreetMap Overpass highway=bus_stop / public_transport=platform within 150m
const VERIFIED_OSM_STOPS = new Set([
  'Vinayak Nagar',
  'Anandbagh',
  'Lakdikapool',
  'Mehdipatnam',
  'Autonagar',
  'Panama',
  'Chinthalkunta Check Post',
  'LB Nagar',
  'Chaitanyapuri',
  'Dilsukhnagar',
  'Malakpet',
  'Uppal Bus Stop',
  'Uppal X Roads',
  'Shankermutt',
  'Narayanguda',
  'Himayathnagar',
  'Liberty',
  'Ameerpet',
  'Punjagutta',
  'Banjara Hills',
  'Pension Office',
  'Ashoknagar',
  'Lingampally X Roads',
  'Kothaguda X Roads',
  'Pillar No. 600',
  '6 No.',
  'Ashok Nagar',
  'Indira Park',
  'Telugutalli Flyover',
  'Patny',
  'Paradise',
  'Taj Krishna',
]);

// Official VCE Hyderabad stops with road-snapped corrections for previously off-road points
const HYDERABAD_STOPS = {
  VCE: { lat: 17.38075, lng: 78.382638, area: 'Ibrahimbagh', address: 'Vasavi College of Engineering, Ibrahimbagh, Hyderabad' },

  // BUS 11 – ECIL X Roads to VCE
  'Radhika Theatre': { lat: 17.4793, lng: 78.5698, area: 'ECIL', address: 'Radhika Theatre, ECIL X Roads, Hyderabad' },
  'A.S. Rao Nagar': { lat: 17.4761, lng: 78.5612, area: 'A.S. Rao Nagar', address: 'A.S. Rao Nagar Main Road, Hyderabad' },
  'Naredmet X Roads': { lat: 17.4795, lng: 78.5453, area: 'Neredmet', address: 'Neredmet X Roads, Secunderabad' },
  'Vinayak Nagar': { lat: 17.4743, lng: 78.5382, area: 'Neredmet', address: 'Vinayak Nagar, Neredmet, Secunderabad' },
  'Krupa Complex': { lat: 17.4685, lng: 78.5356, area: 'Safilguda', address: 'Krupa Complex, Safilguda, Secunderabad' },
  Safilguda: { lat: 17.4648, lng: 78.5349, area: 'Safilguda', address: 'Safilguda X Roads, Secunderabad' },
  Anandbagh: { lat: 17.4601, lng: 78.5364, area: 'Anandbagh', address: 'Anandbagh X Roads, Malkajgiri, Secunderabad' },
  'Vani Nagar': { lat: 17.4562, lng: 78.5352, area: 'Malkajgiri', address: 'Vani Nagar, Malkajgiri, Secunderabad' },
  'Anu Tex': { lat: 17.4525, lng: 78.5335, area: 'Malkajgiri', address: 'Anu Tex, Malkajgiri, Secunderabad' },
  Malkajgiri: { lat: 17.4486, lng: 78.5305, area: 'Malkajgiri', address: 'Malkajgiri Bus Stop, Secunderabad' },
  Mirzalguda: { lat: 17.4436, lng: 78.5262, area: 'Mirjalguda', address: 'Mirjalguda, Malkajgiri, Secunderabad' },
  Lalaguda: { lat: 17.4366, lng: 78.5236, area: 'Lalaguda', address: 'Lalaguda, Secunderabad' },
  Mettiguda: { lat: 17.4337, lng: 78.5186, area: 'Mettuguda', address: 'Mettuguda Metro Station, Secunderabad' },
  'Rail Nilayam': { lat: 17.4342, lng: 78.5082, area: 'Secunderabad', address: 'Rail Nilayam, Secunderabad' },
  Sangeeth: { lat: 17.4378, lng: 78.5015, area: 'Secunderabad', address: 'Sangeeth X Roads, Secunderabad' },
  'Chilkalguda X Roads': { lat: 17.4292, lng: 78.5078, area: 'Chilkalguda', address: 'Chilkalguda X Roads, Secunderabad' },
  'Boiguda X Roads': { lat: 17.4234, lng: 78.4978, area: 'Boiguda', address: 'Bhoiguda X Roads, Secunderabad' },
  'Musheerabad X Roads': { lat: 17.4192, lng: 78.4998, area: 'Musheerabad', address: 'Musheerabad X Roads, Hyderabad' },
  Kawadiguda: { lat: 17.416762, lng: 78.486973, area: 'Kawadiguda', address: 'Kavadiguda Main Road, Hyderabad' },
  'Lower Tankbund': { lat: 17.4112, lng: 78.481, area: 'Tank Bund', address: 'Lower Tank Bund Road, Hyderabad' },
  Lakdikapool: { lat: 17.4046, lng: 78.4622, area: 'Lakdikapul', address: 'Lakdikapul Metro Station, Hyderabad' },
  Mehdipatnam: { lat: 17.3958, lng: 78.4312, area: 'Mehdipatnam', address: 'Mehdipatnam Bus Stand, Hyderabad' },

  // BUS 12 – Vanasthalipuram Sushma Theatre to VCE
  Autonagar: { lat: 17.3292, lng: 78.5795, area: 'Vanasthalipuram', address: 'Autonagar, Vanasthalipuram, Hyderabad' },
  'Sushma Theatre': { lat: 17.3338, lng: 78.5691, area: 'Vanasthalipuram', address: 'Sushma Theatre, Vanasthalipuram, Hyderabad' },
  Panama: { lat: 17.3396, lng: 78.5621, area: 'Vanasthalipuram', address: 'Panama Godown, Vanasthalipuram, Hyderabad' },
  'Chinthalkunta Check Post': { lat: 17.3435, lng: 78.5568, area: 'LB Nagar', address: 'Chinthalkunta Check Post, LB Nagar, Hyderabad' },
  'LB Nagar': { lat: 17.3457, lng: 78.5522, area: 'LB Nagar', address: 'LB Nagar Ring Road Junction, Hyderabad' },
  'NTR Nagar': { lat: 17.3514, lng: 78.548, area: 'LB Nagar', address: 'NTR Nagar, LB Nagar, Hyderabad' },
  'Asthalaxmi Temple': { lat: 17.3588, lng: 78.545, area: 'Kothapet', address: 'Ashtalaxmi Temple Arch, Kothapet, Hyderabad' },
  'Kothapet Market': { lat: 17.3676, lng: 78.5416, area: 'Kothapet', address: 'Kothapet Fruit Market, Hyderabad' },
  Chaitanyapuri: { lat: 17.3688, lng: 78.5326, area: 'Dilsukhnagar', address: 'Chaitanyapuri Metro Station, Hyderabad' },
  Dilsukhnagar: { lat: 17.3686, lng: 78.5247, area: 'Dilsukhnagar', address: 'Dilsukhnagar Bus Stand, Hyderabad' },
  Malakpet: { lat: 17.3724, lng: 78.5008, area: 'Malakpet', address: 'Malakpet Metro Station, Hyderabad' },
  'Nalgonda X Roads': { lat: 17.3747, lng: 78.4943, area: 'Malakpet', address: 'Nalgonda X Roads, Malakpet, Hyderabad' },
  Chaderghat: { lat: 17.3792, lng: 78.4888, area: 'Chaderghat', address: 'Chaderghat X Roads, Hyderabad' },
  'Moinza Market': { lat: 17.3841, lng: 78.4744, area: 'Abids', address: 'Moazzam Jahi Market, Hyderabad' },
  Abids: { lat: 17.3905, lng: 78.4754, area: 'Abids', address: 'Abids GPO Circle, Hyderabad' },
  Nampally: { lat: 17.3924, lng: 78.4694, area: 'Nampally', address: 'Nampally Railway Station, Hyderabad' },
  'Public Gardens': { lat: 17.3992, lng: 78.4666, area: 'Nampally', address: 'Public Gardens, Nampally, Hyderabad' },

  // BUS 13 – Uppal Depot to VCE
  'Peerzadigua Kaman': { lat: 17.4025, lng: 78.5912, area: 'Peerzadiguda', address: 'Peerzadiguda Kaman, Uppal, Hyderabad' },
  'Uppal Bus Stop': { lat: 17.4018, lng: 78.5675, area: 'Uppal', address: 'Uppal Bus Depot / Bus Stop, Hyderabad' },
  'Uppal X Roads': { lat: 17.4021, lng: 78.5601, area: 'Uppal', address: 'Uppal X Roads, Hyderabad' },
  'Survey of India': { lat: 17.404461, lng: 78.550858, area: 'Uppal', address: 'Survey of India, Uppal Main Road, Hyderabad' },
  'Street No. 8 Main Road': { lat: 17.4126, lng: 78.5432, area: 'Habsiguda', address: 'Street No. 8 Main Road, Habsiguda, Hyderabad' },
  'Habsiguda X Roads': { lat: 17.415691, lng: 78.539656, area: 'Habsiguda', address: 'Habsiguda X Roads, Hyderabad' },
  Tarnaka: { lat: 17.4281, lng: 78.5338, area: 'Tarnaka', address: 'Tarnaka X Roads, Secunderabad' },
  Adikmet: { lat: 17.4138, lng: 78.5236, area: 'Adikmet', address: 'Adikmet Flyover, Vidyanagar, Hyderabad' },
  Vidyanagar: { lat: 17.4058, lng: 78.5138, area: 'Vidyanagar', address: 'Vidyanagar, Hyderabad' },
  Shankermutt: { lat: 17.4021, lng: 78.5082, area: 'Nallakunta', address: 'Shankermutt, Nallakunta, Hyderabad' },
  'Nallakunta Fever Hospital': { lat: 17.3982, lng: 78.5048, area: 'Nallakunta', address: 'Fever Hospital, Nallakunta, Hyderabad' },
  'Barkathpura X Roads': { lat: 17.3948, lng: 78.4975, area: 'Barkatpura', address: 'Barkatpura X Roads, Hyderabad' },
  Narayanguda: { lat: 17.3965, lng: 78.4902, area: 'Narayanguda', address: 'Narayanguda Flyover, Hyderabad' },
  Himayathnagar: { lat: 17.4018, lng: 78.4832, area: 'Himayatnagar', address: 'Himayatnagar Main Road, Hyderabad' },
  Liberty: { lat: 17.404714, lng: 78.478007, area: 'Basheerbagh', address: 'Liberty X Roads, Himayatnagar, Hyderabad' },
  Nanalnagar: { lat: 17.3924, lng: 78.4192, area: 'Nanal Nagar', address: 'Nanal Nagar X Roads, Tolichowki, Hyderabad' },

  // BUS 14 – KPHB JNTU to VCE
  'Vivekanandnagar Colony': { lat: 17.4988, lng: 78.4042, area: 'Kukatpally', address: 'Vivekananda Nagar Colony, Kukatpally, Hyderabad' },
  'Kukatpally Metro Station': { lat: 17.4848, lng: 78.4112, area: 'Kukatpally', address: 'Kukatpally Metro Station, NH65, Hyderabad' },
  'BJP Office': { lat: 17.4795, lng: 78.4175, area: 'Kukatpally', address: 'Kukatpally BJP Office, Hyderabad' },
  'Moosapet X Roads': { lat: 17.4695, lng: 78.4235, area: 'Moosapet', address: 'Moosapet X Roads, Hyderabad' },
  Bharathnagar: { lat: 17.4638, lng: 78.4282, area: 'Bharathnagar', address: 'Bharat Nagar Metro Station, Hyderabad' },
  Erragadda: { lat: 17.4545, lng: 78.4342, area: 'Erragadda', address: 'Erragadda Metro Station, Hyderabad' },
  ESI: { lat: 17.447402, lng: 78.437849, area: 'Erragadda', address: 'ESI Hospital Metro Station, Hyderabad' },
  'SR Nagar': { lat: 17.4426, lng: 78.4423, area: 'SR Nagar', address: 'S.R. Nagar Metro Station, Hyderabad' },
  Ameerpet: { lat: 17.4359, lng: 78.4446, area: 'Ameerpet', address: 'Ameerpet Metro Interchange, Hyderabad' },
  Punjagutta: { lat: 17.4271, lng: 78.4508, area: 'Panjagutta', address: 'Panjagutta X Roads, Hyderabad' },
  'Nagarjuna Circle': { lat: 17.4235, lng: 78.4485, area: 'Panjagutta', address: 'Nagarjuna Circle, Panjagutta, Hyderabad' },
  'Banjara Hills': { lat: 17.4185, lng: 78.4488, area: 'Banjara Hills', address: 'Banjara Hills Road No. 1, Hyderabad' },
  'Pension Office': { lat: 17.407, lng: 78.4518, area: 'Masab Tank', address: 'Pension Office, Masab Tank, Hyderabad' },
  'Masab Tank': { lat: 17.4024, lng: 78.4526, area: 'Masab Tank', address: 'Masab Tank Flyover, Hyderabad' },
  NMDC: { lat: 17.4012, lng: 78.4478, area: 'Masab Tank', address: 'NMDC, Masab Tank, Hyderabad' },

  // BUS 15 – Beeramguda to VCE
  Ashoknagar: { lat: 17.5085, lng: 78.2995, area: 'Beeramguda', address: 'Ashok Nagar, Beeramguda / BHEL, Hyderabad' },
  'Lingampally X Roads': { lat: 17.4955, lng: 78.3168, area: 'Lingampally', address: 'Lingampally X Roads, Hyderabad' },
  Chandanagar: { lat: 17.4932, lng: 78.3278, area: 'Chandanagar', address: 'Chandanagar Main Road, Hyderabad' },
  Gangaram: { lat: 17.4926, lng: 78.3345, area: 'Chandanagar', address: 'Gangaram Bus Stop, Chandanagar, Hyderabad' },
  Madinaguda: { lat: 17.4929, lng: 78.3422, area: 'Madinaguda', address: 'Madinaguda X Roads, Hyderabad' },
  'Alwyn X Roads': { lat: 17.4941, lng: 78.3548, area: 'Miyapur', address: 'Alwyn X Roads, Miyapur, Hyderabad' },
  Hafeezpet: { lat: 17.4822, lng: 78.3562, area: 'Hafeezpet', address: 'Hafeezpet Flyover, Hyderabad' },
  Kondapur: { lat: 17.4622, lng: 78.3568, area: 'Kondapur', address: 'Kondapur X Roads, Hyderabad' },
  'Kothaguda X Roads': { lat: 17.4585, lng: 78.3662, area: 'Kondapur', address: 'Kothaguda X Roads, Hyderabad' },
  Gachibowli: { lat: 17.4401, lng: 78.3489, area: 'Gachibowli', address: 'Gachibowli Junction, Hyderabad' },
  'Outer Ring Road': { lat: 17.420268, lng: 78.348254, area: 'Nanakramguda', address: 'Outer Ring Road Junction, Nanakramguda, Hyderabad' },
  Narsing: { lat: 17.3865, lng: 78.3564, area: 'Narsingi', address: 'Narsingi Junction, Hyderabad' },

  // BUS 15A – Miyapur to VCE
  'Pillar No. 600': { lat: 17.4968, lng: 78.3614, area: 'Miyapur', address: 'Metro Pillar No. 600, Miyapur, Hyderabad' },
  Hydernagar: { lat: 17.4965, lng: 78.3742, area: 'Hydernagar', address: 'Hydernagar, Kukatpally, Hyderabad' },
  'Nizampet X Roads': { lat: 17.4962, lng: 78.3848, area: 'Nizampet', address: 'Nizampet X Roads, KPHB, Hyderabad' },
  JNTUH: { lat: 17.493592, lng: 78.389761, area: 'KPHB', address: 'JNTU Hyderabad Main Gate, KPHB, Hyderabad' },
  'Malaysian Township': { lat: 17.4822, lng: 78.391, area: 'KPHB', address: 'Malaysian Township, KPHB, Hyderabad' },
  'Hitech City': { lat: 17.4482, lng: 78.3808, area: 'HITEC City', address: 'HITEC City Cyber Towers, Hyderabad' },
  Mindspace: { lat: 17.4416, lng: 78.3806, area: 'Madhapur', address: 'Mindspace Junction, HITEC City, Hyderabad' },

  // BUS 16 – Nagole X Roads to VCE
  'Ramanthapur HPS': { lat: 17.3945, lng: 78.5372, area: 'Ramanthapur', address: 'Hyderabad Public School, Ramanthapur, Hyderabad' },
  'Amberpet X Roads': { lat: 17.3915, lng: 78.5186, area: 'Amberpet', address: 'Amberpet X Roads, Hyderabad' },
  '6 No.': { lat: 17.3924, lng: 78.5129, area: 'Amberpet', address: '6 No. Junction, Amberpet, Hyderabad' },
  'Shivam Road': { lat: 17.3988, lng: 78.5142, area: 'Shivam Road', address: 'Shivam Road, Vidyanagar, Hyderabad' },
  'Vidyanagar X Roads': { lat: 17.4038, lng: 78.512, area: 'Vidyanagar', address: 'Vidyanagar X Roads, Hyderabad' },
  VST: { lat: 17.4038, lng: 78.4969, area: 'RTC X Roads', address: 'VST X Roads, Azamabad, Hyderabad' },
  'RTC X Roads': { lat: 17.4064, lng: 78.4965, area: 'RTC X Roads', address: 'RTC X Roads, Hyderabad' },
  'Ashok Nagar': { lat: 17.4085, lng: 78.4902, area: 'Ashok Nagar', address: 'Ashok Nagar X Roads, Hyderabad' },
  'Indira Park': { lat: 17.4105, lng: 78.4818, area: 'Lower Tank Bund', address: 'Indira Park Gate, Hyderabad' },
  'Telugutalli Flyover': { lat: 17.4075, lng: 78.4728, area: 'Secretariat', address: 'Telugu Talli Flyover, Hyderabad' },

  // BUS 17 – Alwal Indira Gandhi Statue to VCE
  'Alwal Main Road': { lat: 17.500563, lng: 78.504499, area: 'Alwal', address: 'Alwal Main Road, Secunderabad' },
  Lothukunta: { lat: 17.4922, lng: 78.5068, area: 'Lothkunta', address: 'Lothkunta Junction, Alwal, Secunderabad' },
  'Lal Bazar': { lat: 17.4845, lng: 78.5055, area: 'Tirumalagiri', address: 'Lal Bazar, Tirumalagiri, Secunderabad' },
  Tirumalagiri: { lat: 17.4765, lng: 78.5028, area: 'Tirumalagiri', address: 'Tirumalagiri X Roads, Secunderabad' },
  Kharkhana: { lat: 17.4605, lng: 78.5005, area: 'Karkhana', address: 'Karkhana Main Road, Secunderabad' },
  JBS: { lat: 17.4488, lng: 78.4981, area: 'Secunderabad', address: 'Jubilee Bus Station (JBS), Secunderabad' },
  Patny: { lat: 17.4426, lng: 78.4942, area: 'Secunderabad', address: 'Patny Centre, Secunderabad' },
  Paradise: { lat: 17.4435, lng: 78.4865, area: 'Secunderabad', address: 'Paradise Circle, Secunderabad' },
  Begumpet: { lat: 17.4418, lng: 78.4628, area: 'Begumpet', address: 'Begumpet Main Road, Hyderabad' },
  'Taj Krishna': { lat: 17.416197, lng: 78.448962, area: 'Banjara Hills', address: 'Taj Krishna, Banjara Hills, Hyderabad' },

  // BUS 18 – Vanasthalipuram Rythu Bazar to VCE
  'Rythu Bazar': { lat: 17.3267, lng: 78.567, area: 'Vanasthalipuram', address: 'Rythu Bazar, Vanasthalipuram, Hyderabad' },
  'Vydehi Nagar Circle': { lat: 17.3242, lng: 78.5625, area: 'Vanasthalipuram', address: 'Vydehi Nagar Circle, Vanasthalipuram, Hyderabad' },
  'B.N. Reddy Signal': { lat: 17.3198, lng: 78.5565, area: 'BN Reddy Nagar', address: 'B.N. Reddy Nagar Signal, Hyderabad' },
  Hasthinapuram: { lat: 17.3245, lng: 78.5502, area: 'Hasthinapuram', address: 'Hastinapuram X Roads, Hyderabad' },
  Omkarnagar: { lat: 17.3292, lng: 78.5455, area: 'LB Nagar', address: 'Omkar Nagar, Sagar Ring Road, Hyderabad' },
  'Sagar Ring Road': { lat: 17.3352, lng: 78.5425, area: 'LB Nagar', address: 'Sagar Ring Road Junction, Hyderabad' },
  'TKR Kaman': { lat: 17.3248, lng: 78.5355, area: 'Meerpet', address: 'TKR Kaman, Meerpet, Hyderabad' },
  Gayatrinagar: { lat: 17.3315, lng: 78.5338, area: 'Jillelaguda', address: 'Gayatri Nagar X Roads, Hyderabad' },
  'Manda Mallamma': { lat: 17.3338, lng: 78.5305, area: 'Karmanghat', address: 'Manda Mallamma X Roads, Hyderabad' },

  // BUS 19 – Sagar Ring Road to VCE
  Bairamalguda: { lat: 17.3375, lng: 78.5408, area: 'Bairamalguda', address: 'Bairamalguda X Roads, Hyderabad' },
  Karmanghat: { lat: 17.3408, lng: 78.5305, area: 'Karmanghat', address: 'Karmanghat Hanuman Temple, Hyderabad' },
  'RTC Colony': { lat: 17.3435, lng: 78.5235, area: 'Champapet', address: 'RTC Colony, Champapet, Hyderabad' },
  Chempapet: { lat: 17.3465, lng: 78.5175, area: 'Champapet', address: 'Champapet X Roads, Hyderabad' },
  'Santhoshnagar Bharat Gardens': { lat: 17.3485, lng: 78.5112, area: 'Santosh Nagar', address: 'Bharat Gardens, Santosh Nagar, Hyderabad' },
  'Santoshnagar IS Sadan': { lat: 17.3502, lng: 78.5068, area: 'Santosh Nagar', address: 'IS Sadan X Roads, Santosh Nagar, Hyderabad' },
  'Yadagiri Theatre': { lat: 17.3465, lng: 78.5042, area: 'Santosh Nagar', address: 'Yadagiri Theatre, Santosh Nagar, Hyderabad' },
  'Owaisi Hospital': { lat: 17.3432, lng: 78.5008, area: 'Kanchanbagh', address: 'Owaisi Hospital, Kanchanbagh, Hyderabad' },
  'Midhani X Roads': { lat: 17.3405, lng: 78.4975, area: 'Midhani', address: 'Midhani X Roads, Kanchanbagh, Hyderabad' },
  DRDO: { lat: 17.3382, lng: 78.4935, area: 'Kanchanbagh', address: 'DRDO Apollo Bus Stop, Hyderabad' },
  Chandrayanagutta: { lat: 17.3315, lng: 78.4775, area: 'Chandrayangutta', address: 'Chandrayangutta Flyover, Hyderabad' },
  'Aramghar X Roads': { lat: 17.3335, lng: 78.4425, area: 'Aramghar', address: 'Aramghar X Roads, Rajendranagar, Hyderabad' },
  'Rajendra Nagar': { lat: 17.3425, lng: 78.4315, area: 'Rajendranagar', address: 'Rajendra Nagar Main Road, Hyderabad' },
  Attapur: { lat: 17.3672, lng: 78.4302, area: 'Attapur', address: 'Attapur Pillar 143, PVNR Expressway, Hyderabad' },

  // BUS 20 – Kalimandir to VCE
  Kalimandir: { lat: 17.3595, lng: 78.3848, area: 'Bandlaguda Jagir', address: 'Kalimandir, Bandlaguda Jagir, Hyderabad' },
  'Bandlaguda Jagir': { lat: 17.3642, lng: 78.3915, area: 'Bandlaguda Jagir', address: 'Bandlaguda Jagir Main Road, Hyderabad' },
  Suncity: { lat: 17.368207, lng: 78.401746, area: 'Suncity', address: 'Suncity Junction, Bandlaguda, Hyderabad' },
};

const OFFICIAL_VCE_ROUTES = [
  {
    busNumber: 'BUS 11',
    code: 'BUS-11',
    name: 'BUS 11 – ECIL X Roads to VCE',
    startingLocation: 'ECIL X Roads',
    morningPickupTime: '7:45 AM',
    eveningDepartureTime: '4:35 PM',
    color: '#2563EB',
    regNumber: 'TS-07-UB-1101',
    stops: [
      'Radhika Theatre', 'A.S. Rao Nagar', 'Naredmet X Roads', 'Vinayak Nagar', 'Krupa Complex',
      'Safilguda', 'Anandbagh', 'Vani Nagar', 'Anu Tex', 'Malkajgiri', 'Mirzalguda', 'Lalaguda',
      'Mettiguda', 'Rail Nilayam', 'Sangeeth', 'Chilkalguda X Roads', 'Boiguda X Roads',
      'Musheerabad X Roads', 'Kawadiguda', 'Lower Tankbund', 'Lakdikapool', 'Mehdipatnam', 'VCE',
    ],
  },
  {
    busNumber: 'BUS 12',
    code: 'BUS-12',
    name: 'BUS 12 – Vanasthalipuram Sushma Theatre to VCE',
    startingLocation: 'Vanasthalipuram Sushma Theatre',
    morningPickupTime: '8:00 AM',
    eveningDepartureTime: '4:35 PM',
    color: '#0D9488',
    regNumber: 'TS-07-UB-1202',
    stops: [
      'Autonagar', 'Sushma Theatre', 'Panama', 'Chinthalkunta Check Post', 'LB Nagar', 'NTR Nagar',
      'Asthalaxmi Temple', 'Kothapet Market', 'Chaitanyapuri', 'Dilsukhnagar', 'Malakpet',
      'Nalgonda X Roads', 'Chaderghat', 'Moinza Market', 'Abids', 'Nampally', 'Public Gardens', 'VCE',
    ],
  },
  {
    busNumber: 'BUS 13',
    code: 'BUS-13',
    name: 'BUS 13 – Uppal Depot to VCE',
    startingLocation: 'Uppal Depot',
    morningPickupTime: '8:00 AM',
    eveningDepartureTime: '4:35 PM',
    color: '#7C3AED',
    regNumber: 'TS-07-UB-1303',
    stops: [
      'Peerzadigua Kaman', 'Uppal Bus Stop', 'Uppal X Roads', 'Survey of India',
      'Street No. 8 Main Road', 'Habsiguda X Roads', 'Tarnaka', 'Adikmet', 'Vidyanagar',
      'Shankermutt', 'Nallakunta Fever Hospital', 'Barkathpura X Roads', 'Narayanguda',
      'Himayathnagar', 'Liberty', 'Lakdikapool', 'Mehdipatnam', 'Nanalnagar', 'VCE',
    ],
  },
  {
    busNumber: 'BUS 14',
    code: 'BUS-14',
    name: 'BUS 14 – KPHB JNTU to VCE',
    startingLocation: 'KPHB JNTU',
    morningPickupTime: '8:10 AM',
    eveningDepartureTime: '4:35 PM',
    color: '#DC2626',
    regNumber: 'TS-07-UB-1404',
    stops: [
      'Vivekanandnagar Colony', 'Kukatpally Metro Station', 'BJP Office', 'Moosapet X Roads',
      'Bharathnagar', 'Erragadda', 'ESI', 'SR Nagar', 'Ameerpet', 'Punjagutta', 'Nagarjuna Circle',
      'Banjara Hills', 'Pension Office', 'Masab Tank', 'NMDC', 'Mehdipatnam', 'VCE',
    ],
  },
  {
    busNumber: 'BUS 15',
    code: 'BUS-15',
    name: 'BUS 15 – Beeramguda to VCE',
    startingLocation: 'Beeramguda',
    morningPickupTime: '8:15 AM',
    eveningDepartureTime: '4:35 PM',
    color: '#EA580C',
    regNumber: 'TS-07-UB-1505',
    stops: [
      'Ashoknagar', 'Lingampally X Roads', 'Chandanagar', 'Gangaram', 'Madinaguda',
      'Alwyn X Roads', 'Hafeezpet', 'Kondapur', 'Kothaguda X Roads', 'Gachibowli',
      'Outer Ring Road', 'Narsing', 'VCE',
    ],
  },
  {
    busNumber: 'BUS 15A',
    code: 'BUS-15A',
    name: 'BUS 15A – Miyapur to VCE',
    startingLocation: 'Miyapur',
    morningPickupTime: '8:15 AM',
    eveningDepartureTime: '4:35 PM',
    color: '#D97706',
    regNumber: 'TS-07-UB-1506',
    stops: [
      'Pillar No. 600', 'Hydernagar', 'Nizampet X Roads', 'JNTUH', 'Malaysian Township',
      'Hitech City', 'Mindspace', 'Gachibowli', 'Outer Ring Road', 'Narsing', 'VCE',
    ],
  },
  {
    busNumber: 'BUS 16',
    code: 'BUS-16',
    name: 'BUS 16 – Nagole X Roads to VCE',
    startingLocation: 'Nagole X Roads',
    morningPickupTime: '7:55 AM',
    eveningDepartureTime: '4:35 PM',
    color: '#059669',
    regNumber: 'TS-07-UB-1607',
    stops: [
      'Uppal X Roads', 'Ramanthapur HPS', 'Amberpet X Roads', '6 No.', 'Shivam Road',
      'Vidyanagar X Roads', 'VST', 'RTC X Roads', 'Ashok Nagar', 'Indira Park',
      'Telugutalli Flyover', 'Lakdikapool', 'Mehdipatnam', 'VCE',
    ],
  },
  {
    busNumber: 'BUS 17',
    code: 'BUS-17',
    name: 'BUS 17 – Alwal Indira Gandhi Statue to VCE',
    startingLocation: 'Alwal Indira Gandhi Statue',
    morningPickupTime: '8:00 AM',
    eveningDepartureTime: '4:35 PM',
    color: '#DB2777',
    regNumber: 'TS-07-UB-1708',
    stops: [
      'Alwal Main Road', 'Lothukunta', 'Lal Bazar', 'Tirumalagiri', 'Kharkhana', 'JBS',
      'Patny', 'Paradise', 'Begumpet', 'Punjagutta', 'Nagarjuna Circle', 'Banjara Hills',
      'Taj Krishna', 'Pension Office', 'Masab Tank', 'NMDC', 'Mehdipatnam', 'VCE',
    ],
  },
  {
    busNumber: 'BUS 18',
    code: 'BUS-18',
    name: 'BUS 18 – Vanasthalipuram Rythu Bazar to VCE',
    startingLocation: 'Vanasthalipuram Rythu Bazar',
    morningPickupTime: '8:00 AM',
    eveningDepartureTime: '4:35 PM',
    color: '#4F46E5',
    regNumber: 'TS-07-UB-1809',
    stops: [
      'Rythu Bazar', 'Vydehi Nagar Circle', 'B.N. Reddy Signal', 'Hasthinapuram', 'Omkarnagar',
      'Sagar Ring Road', 'TKR Kaman', 'Gayatrinagar', 'Manda Mallamma', 'VCE',
    ],
  },
  {
    busNumber: 'BUS 19',
    code: 'BUS-19',
    name: 'BUS 19 – Sagar Ring Road to VCE',
    startingLocation: 'Sagar Ring Road',
    morningPickupTime: '8:10 AM',
    eveningDepartureTime: '4:35 PM',
    color: '#0891B2',
    regNumber: 'TS-07-UB-1910',
    stops: [
      'Bairamalguda', 'Karmanghat', 'RTC Colony', 'Chempapet', 'Santhoshnagar Bharat Gardens',
      'Santoshnagar IS Sadan', 'Yadagiri Theatre', 'Owaisi Hospital', 'Midhani X Roads', 'DRDO',
      'Chandrayanagutta', 'Aramghar X Roads', 'Rajendra Nagar', 'Attapur', 'VCE',
    ],
  },
  {
    busNumber: 'BUS 20',
    code: 'BUS-20',
    name: 'BUS 20 – Kalimandir to VCE',
    startingLocation: 'Kalimandir',
    morningPickupTime: '8:55 AM',
    eveningDepartureTime: '4:35 PM',
    color: '#142D4E',
    regNumber: 'TS-07-UB-2011',
    stops: ['Kalimandir', 'Bandlaguda Jagir', 'Suncity', 'VCE'],
  },
];

async function ensureMultiCollegeCompatibility() {
  console.log('[Migration] Checking multi-college database compatibility...');

  // 1. Ensure Vasavi College record exists (preserving existing ID if present)
  let vasavi = await College.findOne({
    collegeName: { $regex: /^Vasavi College/i },
  });
  if (!vasavi) {
    vasavi = await College.create({
      collegeName: 'Vasavi College of Engineering, Ibrahimbagh, Hyderabad',
      code: 'VCE',
      location: 'Ibrahimbagh, Hyderabad',
      address: '9-5-81, Ibrahimbagh, Hyderabad, Telangana 500031',
      city: 'Hyderabad',
      state: 'Telangana',
      latitude: 17.38075,
      longitude: 78.382638,
      status: 'approved',
      isActive: true,
    });
    console.log('[Migration] Created Vasavi College record.');
  } else {
    let changed = false;
    if (!vasavi.code) { vasavi.code = 'VCE'; changed = true; }
    if (!vasavi.city) { vasavi.city = 'Hyderabad'; changed = true; }
    if (!vasavi.state) { vasavi.state = 'Telangana'; changed = true; }
    if (!vasavi.latitude) { vasavi.latitude = 17.38075; vasavi.longitude = 78.382638; changed = true; }
    if (vasavi.isActive === undefined) { vasavi.isActive = true; changed = true; }
    if (changed) await vasavi.save();
  }

  // 2. Preserve and normalize existing CBIT college if present
  const cbit = await College.findOne({ collegeName: { $regex: /^CBIT$/i } });
  if (cbit) {
    let changed = false;
    if (!cbit.code) { cbit.code = 'CBIT'; changed = true; }
    if (!cbit.city) { cbit.city = 'Hyderabad'; changed = true; }
    if (!cbit.state) { cbit.state = 'Telangana'; changed = true; }
    if (!cbit.latitude) { cbit.latitude = 17.3922; cbit.longitude = 78.3196; changed = true; }
    if (cbit.isActive === undefined) { cbit.isActive = true; changed = true; }
    if (changed) await cbit.save();
  }

  // 3. Preserve existing users & safely mark legacy accounts verified + link Vasavi admins
  const legacyUsers = await User.find({});
  for (const u of legacyUsers) {
    let dirty = false;
    if (u.emailVerified === undefined) {
      u.emailVerified = true;
      dirty = true;
    }
    if (!u.approvalStatus) {
      u.approvalStatus = 'approved';
      dirty = true;
    }
    if (u.isActive === undefined) {
      u.isActive = true;
      dirty = true;
    }
    if (!u.collegeId && u.collegeName && /vasavi/i.test(u.collegeName)) {
      u.collegeId = vasavi._id;
      dirty = true;
    }
    if (dirty) {
      await User.updateOne(
        { _id: u._id },
        {
          $set: {
            emailVerified: u.emailVerified,
            approvalStatus: u.approvalStatus,
            isActive: u.isActive,
            ...(u.collegeId ? { collegeId: u.collegeId } : {}),
          },
        }
      );
    }
  }

  // Ensure legacy drivers & students in User have Student/Driver profile docs
  const driverUsers = await User.find({ role: 'driver', approvalStatus: 'approved' });
  for (const du of driverUsers) {
    const drv = await Driver.findOne({ user: du._id });
    if (!drv) {
      await Driver.create({
        user: du._id,
        collegeId: du.collegeId || vasavi._id,
        licenseNumber: `LEGACY-${String(du._id).slice(-6).toUpperCase()}`,
        approvalStatus: 'APPROVED',
        status: 'available',
      });
    } else if (!drv.collegeId && du.collegeId) {
      drv.collegeId = du.collegeId;
      await drv.save();
    }
  }

  const studentUsers = await User.find({ role: 'student', isActive: true });
  for (const su of studentUsers) {
    const st = await Student.findOne({ user: su._id });
    if (!st) {
      await Student.create({
        user: su._id,
        collegeId: su.collegeId || null,
      });
    } else if (!st.collegeId && su.collegeId) {
      st.collegeId = su.collegeId;
      await st.save();
    }
  }

  // 4. Safely import official VCE Hyderabad stops & 11 routes if not yet present for Vasavi College
  const existingVceRouteCount = await Route.countDocuments({ collegeId: vasavi._id });
  if (existingVceRouteCount < OFFICIAL_VCE_ROUTES.length) {
    console.log(`[Migration] Importing official Vasavi College routes (${existingVceRouteCount}/${OFFICIAL_VCE_ROUTES.length} present)...`);
    const stopDocMap = new Map();

    for (const [stopName, info] of Object.entries(HYDERABAD_STOPS)) {
      const verificationStatus = VERIFIED_OSM_STOPS.has(stopName)
        ? 'verified'
        : 'needs_manual_verification';

      let stop = await Stop.findOne({ name: stopName });
      if (!stop) {
        stop = await Stop.create({
          name: stopName,
          area: info.area,
          city: 'Hyderabad, Telangana',
          latitude: info.lat,
          longitude: info.lng,
          address: info.address,
          landmark: info.area,
          createdByCollege: vasavi._id,
          isShared: true,
          verificationStatus,
          verificationNote:
            verificationStatus === 'verified'
              ? 'Matched within 150m of OpenStreetMap bus_stop node'
              : 'Flagged for manual verification by transport admin',
        });
      } else {
        // Ensure off-road coordinates are snapped so OSRM routing works cleanly
        if (
          Math.abs(stop.latitude - info.lat) > 0.0001 ||
          Math.abs(stop.longitude - info.lng) > 0.0001
        ) {
          stop.latitude = info.lat;
          stop.longitude = info.lng;
          stop.address = info.address;
          stop.verificationStatus = verificationStatus;
          await stop.save();
        }
      }
      stopDocMap.set(stopName, stop);
    }

    for (const rDef of OFFICIAL_VCE_ROUTES) {
      const already = await Route.findOne({ collegeId: vasavi._id, code: rDef.code });
      if (already) continue;

      const waypoints = rDef.stops.map((sName) => stopDocMap.get(sName)).filter(Boolean);
      if (waypoints.length < 2) continue;

      const roadCalc = await calculateRoadRoute(waypoints);
      const routeStopsPayload = waypoints.map((stDoc, idx) => {
        const cumMinutes =
          roadCalc.success && roadCalc.legDurations
            ? roadCalc.legDurations.slice(0, idx).reduce((a, b) => a + b, 0)
            : idx * 4;
        return {
          stop: stDoc._id,
          order: idx + 1,
          scheduledTimeOffsetMinutes: cumMinutes,
        };
      });

      const routeDoc = await Route.create({
        collegeId: vasavi._id,
        academicYear: '2026–27',
        busNumber: rDef.busNumber,
        name: rDef.name,
        code: rDef.code,
        startingLocation: rDef.startingLocation,
        destination: 'Vasavi College of Engineering (VCE), Ibrahimbagh, Hyderabad',
        morningPickupTime: rDef.morningPickupTime,
        eveningDepartureTime: rDef.eveningDepartureTime,
        color: rDef.color,
        description: `Official VCE Route (2026–27) • Morning: ${rDef.morningPickupTime} • Evening: ${rDef.eveningDepartureTime}`,
        startPoint: {
          name: rDef.startingLocation,
          latitude: waypoints[0].latitude,
          longitude: waypoints[0].longitude,
          address: waypoints[0].address,
        },
        endPoint: {
          name: 'Vasavi College of Engineering (VCE), Ibrahimbagh, Hyderabad',
          latitude: waypoints[waypoints.length - 1].latitude,
          longitude: waypoints[waypoints.length - 1].longitude,
          address: waypoints[waypoints.length - 1].address,
        },
        stops: routeStopsPayload,
        roadGeometry: roadCalc.success ? roadCalc.roadGeometry : [],
        legDistances: roadCalc.success ? roadCalc.legDistances : [],
        legDurations: roadCalc.success ? roadCalc.legDurations : [],
        routingStatus: roadCalc.success ? 'ok' : 'error',
        routingError: roadCalc.success ? '' : roadCalc.error,
        distanceKm: roadCalc.success ? roadCalc.distanceKm : 0,
        estimatedDurationMinutes: roadCalc.success ? roadCalc.estimatedDurationMinutes : 0,
        active: true,
      });

      await RouteStop.insertMany(
        routeStopsPayload.map((rs) => ({
          route: routeDoc._id,
          stop: rs.stop,
          collegeId: vasavi._id,
          order: rs.order,
          scheduledTimeOffsetMinutes: rs.scheduledTimeOffsetMinutes,
        }))
      );

      // Link or create Bus for this VCE route without overwriting existing driver assignments
      const existingBus = await Bus.findOne({ collegeId: vasavi._id, busNumber: rDef.busNumber });
      if (!existingBus) {
        await Bus.create({
          collegeId: vasavi._id,
          busNumber: rDef.busNumber,
          registrationNumber: rDef.regNumber,
          capacity: 50,
          model: 'Ashok Leyland / Tata Starbus AC',
          status: 'active',
          deviceStatus: 'offline',
          assignedRoute: routeDoc._id,
          lastKnownStop: waypoints[0]._id,
        });
      } else if (!existingBus.assignedRoute) {
        existingBus.assignedRoute = routeDoc._id;
        if (!existingBus.registrationNumber) existingBus.registrationNumber = rDef.regNumber;
        await existingBus.save();
      }

      console.log(
        `[Migration] Imported ${rDef.busNumber} -> ${
          roadCalc.success ? `${roadCalc.distanceKm} km` : `Routing err: ${roadCalc.error}`
        }`
      );
    }
  }

  // 5. Normalize any legacy routes (e.g. CBIT's legacy route with raw routeName / embedded stop objects)
  const rawRoutes = await Route.collection.find({ name: { $exists: false }, routeName: { $exists: true } }).toArray();
  for (const raw of rawRoutes) {
    const rawStops = Array.isArray(raw.stops) ? raw.stops : [];
    const normalizedStops = [];
    const waypoints = [];

    for (let i = 0; i < rawStops.length; i++) {
      const s = rawStops[i];
      if (!s || typeof s.latitude !== 'number' || typeof s.longitude !== 'number') continue;
      if (Math.abs(s.latitude) < 10 && Math.abs(s.longitude) < 10) continue; // skip invalid dummy coords

      let stopDoc = await Stop.findOne({
        name: { $regex: `^${String(s.name || '').trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, $options: 'i' },
      });
      if (!stopDoc) {
        stopDoc = await Stop.create({
          name: (s.name || `Stop ${i + 1}`).trim(),
          area: 'Hyderabad',
          city: 'Hyderabad, Telangana',
          latitude: s.latitude,
          longitude: s.longitude,
          address: `${s.name || 'Stop'}, Hyderabad, Telangana`,
          createdByCollege: raw.collegeId || null,
          isShared: true,
          verificationStatus: 'needs_manual_verification',
        });
      }
      normalizedStops.push({
        stop: stopDoc._id,
        order: s.order || i + 1,
        scheduledTimeOffsetMinutes: i * 4,
      });
      waypoints.push(stopDoc);
    }

    if (waypoints.length >= 2) {
      const calc = await calculateRoadRoute(waypoints);
      await Route.collection.updateOne(
        { _id: raw._id },
        {
          $set: {
            name: raw.routeName,
            code: `RT-${String(raw._id).slice(-4).toUpperCase()}`,
            startingLocation: waypoints[0].name,
            destination: waypoints[waypoints.length - 1].name,
            startPoint: {
              name: waypoints[0].name,
              latitude: waypoints[0].latitude,
              longitude: waypoints[0].longitude,
              address: waypoints[0].address,
            },
            endPoint: {
              name: waypoints[waypoints.length - 1].name,
              latitude: waypoints[waypoints.length - 1].latitude,
              longitude: waypoints[waypoints.length - 1].longitude,
              address: waypoints[waypoints.length - 1].address,
            },
            stops: normalizedStops,
            roadGeometry: calc.success ? calc.roadGeometry : [],
            legDistances: calc.success ? calc.legDistances : [],
            legDurations: calc.success ? calc.legDurations : [],
            distanceKm: calc.success ? calc.distanceKm : 0,
            estimatedDurationMinutes: calc.success ? calc.estimatedDurationMinutes : 0,
            routingStatus: calc.success ? 'ok' : 'error',
            routingError: calc.success ? '' : calc.error,
          },
        }
      );
      console.log(`[Migration] Normalized legacy route "${raw.routeName}"`);
    }
  }

  // 5b. Link legacy buses that use raw `routeId` / `driverId` fields
  const rawBuses = await Bus.collection
    .find({ $or: [{ routeId: { $exists: true } }, { driverId: { $exists: true } }] })
    .toArray();
  for (const rb of rawBuses) {
    const updates = {};
    if (rb.routeId && !rb.assignedRoute) updates.assignedRoute = rb.routeId;
    if (Object.keys(updates).length > 0) {
      await Bus.collection.updateOne({ _id: rb._id }, { $set: updates });
    }
  }

  console.log('[Migration] Multi-college compatibility check complete.');
}

module.exports = {
  ensureMultiCollegeCompatibility,
  HYDERABAD_STOPS,
  OFFICIAL_VCE_ROUTES,
  VERIFIED_OSM_STOPS,
};
