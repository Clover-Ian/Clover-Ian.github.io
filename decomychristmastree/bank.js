/**
 * 题库：100 道「你有多了解我」的题。
 * 原则（参考常见做法）：一个问题只有一个明确答案；
 * 三个干扰项要同样可信，不能一眼看出是凑数的。
 */
window.TREE_BANK = [
  // —— 吃喝 ——
  ['What do I order at a milk tea shop?', ['Plain tea, no sugar', 'Milk tea, half sugar', 'Fruit tea', 'I do not drink milk tea']],
  ['Which do I pick at a hotpot?', ['Beef rolls', 'Shrimp paste', 'Tofu and vegetables', 'I just eat the broth']],
  ['My usual breakfast is…', ['Nothing', 'Bread or toast', 'Congee or noodles', 'Eggs']],
  ['Which snack is always in my bag?', ['Chocolate', 'Crisps', 'Gum', 'Nothing']],
  ['How spicy do I order?', ['No spice', 'Mild', 'Medium', 'Extra spicy']],
  ['Which fruit would I buy first?', ['Mango', 'Strawberries', 'Bananas', 'Apples']],
  ['My coffee order is…', ['Black', 'Latte', 'Iced americano', 'I do not drink coffee']],
  ['At a new restaurant I order…', ['The signature dish', 'Something familiar', 'Whatever is cheapest', 'Ask the waiter']],
  ['Which food do I refuse to share?', ['Fries', 'Dessert', 'Fried chicken', 'I share everything']],
  ['My comfort food is…', ['Noodles', 'Rice with egg', 'Soup', 'Toast']],
  ['Which would I choose for dinner?', ['Sushi', 'Hotpot', 'Burgers', 'Stir-fry at home']],
  ['How do I eat fries?', ['With ketchup', 'With mayo', 'Plain', 'I do not eat fries']],

  // —— 日常习惯 ——
  ['What do I do first after waking up?', ['Check my phone', 'Drink water', 'Wash my face', 'Go back to sleep']],
  ['How many alarms do I set?', ['One', 'Two or three', 'Five or more', 'None']],
  ['My usual bedtime is…', ['Before 11', 'Around midnight', 'After 1am', 'It changes every day']],
  ['My phone battery is usually…', ['Above 50%', 'Around 30%', 'Nearly dead', 'Always charging']],
  ['How long is my shower?', ['Under 5 minutes', 'About 10', 'About 20', 'Until the water runs cold']],
  ['How tidy is my desk?', ['Spotless', 'Neat piles', 'Organised chaos', 'It is a pile']],
  ['How many tabs do I keep open?', ['One or two', 'Around five', 'More than ten', 'I could not tell you']],
  ['When I get home, the first thing I do is…', ['Change clothes', 'Wash my hands', 'Sit down', 'Open the fridge']],
  ['My room at night is…', ['Pitch dark', 'Only a lamp', 'Fairy lights', 'Bright']],
  ['How often do I check my phone?', ['Every few minutes', 'Every hour', 'Only when it buzzes', 'Rarely']],
  ['My shoes go…', ['By the door', 'In the wardrobe', 'Anywhere', 'I wear them inside']],
  ['How do I take notes?', ['By hand, neatly', 'By hand, messy', 'On my laptop', 'I photograph the board']],

  // —— 作息与出门 ——
  ['Morning or night?', ['Morning person', 'Night person', 'Neither', 'Both, badly']],
  ['How early do I get ready?', ['Way too early', 'Just in time', 'Always late', 'Depends on the day']],
  ['If I am running late, I…', ['Skip breakfast', 'Skip the shower', 'Run for it', 'Text that I am late']],
  ['My go-to outfit is…', ['Hoodie and jeans', 'Shirt and trousers', 'Sportswear', 'Whatever is clean']],
  ['Which would I never leave home without?', ['Headphones', 'A charger', 'A water bottle', 'My wallet']],
  ['How do I get around most days?', ['Walk', 'Bus', 'Metro', 'Bike']],
  ['In a car, I sit…', ['Front passenger', 'Back seat', 'Driver', 'I get carsick']],
  ['My bag usually has…', ['Snacks', 'Books', 'A charger and cables', 'Almost nothing']],

  // —— 屏幕与娱乐 ——
  ['Which do I open first in the morning?', ['A chat app', 'A video app', 'A game', 'The news']],
  ['My most-used app is…', ['A chat app', 'A short-video app', 'A game', 'A music app']],
  ['I prefer watching…', ['Films', 'Series', 'Short videos', 'Livestreams']],
  ['Which genre do I pick?', ['Comedy', 'Thriller', 'Romance', 'Documentary']],
  ['My comfort rewatch is…', ['A sitcom', 'An anime', 'A film series', 'I never rewatch']],
  ['Which game would I play?', ['A shooter', 'A puzzle', 'A farming game', 'A racing game']],
  ['Do I read the book or watch the adaptation?', ['Book first', 'Adaptation first', 'Either', 'Neither']],
  ['My music for studying is…', ['Lo-fi', 'Classical', 'Pop', 'Silence']],
  ['Do I skip intros?', ['Always', 'Only long ones', 'Never', 'I skip to the ending']],
  ['My headphones are…', ['Over-ear', 'Earbuds', 'Wired', 'I do not use any']],

  // —— 学习与工作 ——
  ['How do I study for a test?', ['Day by day', 'The night before', 'With friends', 'I do not']],
  ['Group work: I am the one who…', ['Plans everything', 'Does the slides', 'Does the talking', 'Does the quiet part']],
  ['My best subject is…', ['Maths', 'Sciences', 'Languages', 'Arts']],
  ['My worst subject is…', ['Maths', 'Sciences', 'Languages', 'PE']],
  ['Which do I do in a lecture?', ['Take notes', 'Zone out', 'Draw', 'Whisper to a friend']],
  ['My handwriting is…', ['Neat', 'Messy but readable', 'Tiny', 'Unreadable']],
  ['How do I feel about presentations?', ['I enjoy them', 'I can do them', 'I dread them', 'I avoid them']],

  // —— 性格与社交 ——
  ['In a group chat, I…', ['Reply immediately', 'Read and forget', 'Only send memes', 'Lurk silently']],
  ['At a party I am…', ['In the middle', 'In the kitchen', 'On the edge', 'Not there']],
  ['If I call you instead of texting, it means…', ['Big news', 'Something urgent', 'I am bored', 'Wrong button']],
  ['Which do I prefer?', ['Texting', 'Voice notes', 'Calls', 'In person']],
  ['When someone is upset, I…', ['Listen', 'Give advice', 'Make a joke', 'Go quiet']],
  ['How long do I take to reply?', ['Seconds', 'Minutes', 'Hours', 'Days']],
  ['My biggest pet peeve is…', ['Slow walkers', 'Being interrupted', 'Loud chewing', 'Being late']],
  ['Which describes me best?', ['Planner', 'Spontaneous', 'Both', 'Neither']],
  ['When plans get cancelled, I feel…', ['Relieved', 'Annoyed', 'Neutral', 'I suggested it']],
  ['I would rather meet…', ['One friend', 'A small group', 'A big group', 'Nobody']],

  // —— 细节与偏好 ——
  ['My phone wallpaper is…', ['A photo', 'A pattern', 'Solid black', 'The default']],
  ['Which colour do I wear most?', ['Black', 'White', 'Blue', 'Grey']],
  ['My lucky number is…', ['3', '7', '9', '13']],
  ['My favourite season is…', ['Spring', 'Summer', 'Autumn', 'Winter']],
  ['Rain or snow?', ['Rain', 'Snow', 'Sun', 'Wind']],
  ['Which do I prefer: mountains or sea?', ['Mountains', 'Sea', 'Lake', 'City skyline']],
  ['My favourite drink at night is…', ['Water', 'Milk', 'Tea', 'Something fizzy']],
  ['Which do I notice first about someone?', ['Their voice', 'Their shoes', 'Their hair', 'Their energy']],
  ['My most-used emoji is…', ['😭', '🙃', '😎', '❤️']],
  ['Do I sleep with a light on?', ['No', 'A small lamp', 'Fairy lights', 'Sometimes']],

  // —— 小事与习惯 ——
  ['How do I eat a burger?', ['Straight on', 'With cutlery', 'Take it apart', 'I do not']],
  ['Do I make my bed?', ['Every day', 'Sometimes', 'Never', 'Only when guests come']],
  ['My laundry is…', ['Done weekly', 'Done when needed', 'A pile I ignore', 'Someone else does it']],
  ['How do I handle a cold?', ['Sleep it off', 'Medicine immediately', 'Ignore it', 'Tea and soup']],
  ['My go-to gift for a friend is…', ['Something handmade', 'Food', 'Something useful', 'Money']],
  ['Do I keep receipts?', ['All of them', 'Some', 'Never', 'For big buys only']],
  ['How do I pack for a trip?', ['Days before', 'The night before', 'The morning of', 'I forget things']],
  ['My desk chair is…', ['Comfy', 'Broken', 'A stool', 'Whatever is free']],

  // —— 童年与家庭 ——
  ['As a kid, I was…', ['Quiet', 'Loud', 'The leader', 'The one following']],
  ['My family calls me…', ['My full name', 'A nickname', 'Something embarrassing', 'Just my name']],
  ['I learned to ride a bike…', ['Early', 'Late', 'Never', 'I forgot how']],
  ['Which chore did I hate most as a kid?', ['Washing up', 'Tidying my room', 'Taking out the bins', 'Folding laundry']],
  ['My childhood pet was…', ['A dog', 'A cat', 'Fish or a bird', 'None']],
  ['I still own…', ['A childhood toy', 'An old hoodie', 'A school notebook', 'Nothing from then']],

  // —— 小小偏好 ——
  ['Sweet or savoury?', ['Sweet', 'Savoury', 'Both', 'It depends']],
  ['Do I like surprises?', ['Love them', 'Small ones', 'Hate them', 'Only good ones']],
  ['Which would I spend a free afternoon on?', ['Sleeping', 'Gaming', 'Being outside', 'Seeing someone']],
  ['Do I read reviews before buying?', ['Always', 'Sometimes', 'Never', 'Only for expensive things']],
  ['My usual shopping style is…', ['Quick and decided', 'Browsing for ages', 'I bring someone', 'Online only']],
  ['Which do I hate most in winter?', ['Cold hands', 'Dark mornings', 'Dry skin', 'The heating bill']],
  ['If it snows, I…', ['Go outside', 'Take photos', 'Stay in bed', 'Complain about the cold']],
  ['My ideal Friday night is…', ['Out with friends', 'Film at home', 'Gaming', 'Early night']],
  ['Do I sing in the shower?', ['Always', 'Sometimes', 'Only humming', 'Never']],
  ['My favourite thing about this season is…', ['Lights', 'Food', 'Gifts', 'Time off']],
  ['Which do I do when I cannot sleep?', ['Scroll', 'Read', 'Walk around', 'Lie still']],
  ['My favourite kind of weather to go out in is…', ['Cool and dry', 'Warm and sunny', 'Overcast', 'Rainy']],
  ['Do I eat the crusts?', ['Always', 'Sometimes', 'Never', 'I cut them off first']],
  ['How do I order at a counter?', ['Decide before I get there', 'Decide at the counter', 'Ask for a recommendation', 'Let my friend order']],
  ['Which would I pick for a long trip?', ['Window seat', 'Aisle seat', 'Middle seat', 'I would stand']],
  ['My school bag was always…', ['Overfull', 'Neatly packed', 'Half empty', 'A mess']],
  ['Which do I do with a new phone?', ['Case and screen protector', 'Case only', 'Nothing', 'I drop it immediately']],
];
