import { Update, Start, On, Action } from 'nestjs-telegraf';
import { Context, Markup } from 'telegraf';
import { PrismaClient } from '@prisma/client';
import { Logger } from '@nestjs/common';

const prisma = new PrismaClient();

@Update()
export class BotUpdate {
  private readonly logger = new Logger(BotUpdate.name);
  private basket = { burger: 0, pizza: 0, drink: 0, snack: 0 };
  private ADMIN_GROUP_ID = -1003979011507;

  private itemImages = {
    burger: 'https://images.unsplash.com/photo-1571091718767-18b5b1457add?q=80&w=1000&auto=format&fit=crop',
    pizza: 'https://images.unsplash.com/photo-1513104890138-7c749659a591?q=80&w=1000&auto=format&fit=crop',
    drink: 'https://images.unsplash.com/photo-1622483767028-3f66f32aef97?q=80&w=1000&auto=format&fit=crop',
    snack: 'https://images.unsplash.com/photo-1573080496219-bb080dd4f877?q=80&w=1000&auto=format&fit=crop'
  };

  @Start()
  async onStart(ctx: Context) {
    await ctx.reply(
      "Salom! 👋 Fast Food botimizga xush kelibsiz! ✨",
      Markup.keyboard([[Markup.button.contactRequest('📱 Ro‘yxatdan o‘tish')]]).oneTime().resize()
    );
  }

  @On('contact')
  async onContact(ctx: Context) {
    await ctx.reply("Ajoyib! ✅ Endi menyudan mahsulotlarni tanlashingiz mumkin.");
    await this.showMainMenu(ctx);
  }

  async showMainMenu(ctx: any) {
    await ctx.reply(
      "Keling, mazali taom tanlaymiz! 👇😋",
      Markup.keyboard([
        ['🍔 Burgerlar', '🍕 Pitsalar'],
        ['🥤 Ichimliklar', '🍟 Gazaklar'],
        ['🛒 Savatcha', '📍 Mening manzillarim']
      ]).resize()
    );
  }

  @On('text')
  async onMessage(ctx: any) {
    const text = ctx.message.text;
    if (text === '🍔 Burgerlar') await this.sendItemMenu(ctx, 'Burger', 'burger');
    else if (text === '🍕 Pitsalar') await this.sendItemMenu(ctx, 'Pizza', 'pizza');
    else if (text === '🥤 Ichimliklar') await this.sendItemMenu(ctx, 'Coca-Cola', 'drink');
    else if (text === '🍟 Gazaklar') await this.sendItemMenu(ctx, 'Fri/Gazak', 'snack');
    else if (text === '🛒 Savatcha') await this.showBasket(ctx);
    else if (text === '📍 Mening manzillarim') await this.showMyAddresses(ctx);
    else if (text === '/start') await this.onStart(ctx);
  }

  async sendItemMenu(ctx: any, name: string, type: string) {
    const count = this.basket[type] || 0;
    const menu = Markup.inlineKeyboard([
      [
        Markup.button.callback('➖', `minus_${type}`),
        Markup.button.callback(`${count}`, 'count_display'),
        Markup.button.callback('➕', `plus_${type}`)
      ],
      [Markup.button.callback('✅ Savatchaga qo\'shish', 'add_to_basket')]
    ]);

    const caption = `**${name}** ✨\n\nMazali va issiq holatda yetkazib beriladi! 👨‍🍳`;

    if (ctx.callbackQuery) {
      await ctx.editMessageCaption(caption, { parse_mode: 'Markdown', reply_markup: menu.reply_markup }).catch((e) => this.logger.error(e));
    } else {
      await ctx.replyWithPhoto(this.itemImages[type], { caption, parse_mode: 'Markdown', reply_markup: menu.reply_markup });
    }
  }

  async showMyAddresses(ctx: Context) {
    const userId = ctx.from?.id;
    if (!userId) return;

    try {
      const addresses = await prisma.userAddress.findMany({
        where: { userId: BigInt(userId) },
        take: 5,
        orderBy: { createdAt: 'desc' }
      });

      if (addresses.length === 0) {
        return ctx.reply("Sizda hali saqlangan manzillar yo'q. 📍");
      }

      let msg = "📍 **Sizning oxirgi manzillaringiz:**\n\n";
      addresses.forEach((addr, index) => {
        msg += `${index + 1}. [Xaritada ko'rish](https://www.google.com/maps?q=$${addr.latitude},${addr.longitude})\n`;
      });

      await ctx.replyWithMarkdown(msg);
    } catch (e) {
      this.logger.error("Manzillarni yuklashda xato:", e);
    }
  }

  @Action(/^(plus|minus)_(burger|pizza|drink|snack)$/)
  async handleCounters(ctx: any) {
    const [, action, type] = ctx.match;
    if (action === 'plus') this.basket[type]++;
    else if (action === 'minus' && this.basket[type] > 0) this.basket[type]--;

    await ctx.answerCbQuery().catch((e) => this.logger.warn(e));
    const nameMap = { burger: 'Burger', pizza: 'Pizza', drink: 'Coca-Cola', snack: 'Fri/Gazak' };
    await this.sendItemMenu(ctx, nameMap[type], type);
  }

  @On('location')
  async onLocation(ctx: any) {
    try {
      const user = ctx.from;
      const loc = ctx.message.location;
      if (!user || !loc) return;

      await prisma.userAddress.create({
        data: {
          userId: BigInt(user.id),
          latitude: loc.latitude,
          longitude: loc.longitude
        }
      });

      await ctx.reply("Rahmat! Manzilingiz eslab qolindi va buyurtma yuborildi. ✅");

      let orderMsg = `🔔 **YANGI BUYURTMA!**\n\n👤 Mijoz: ${user.first_name}\n🆔 ID: ${user.id}\n🛍 **Mahsulotlar:**\n`;
      if (this.basket.burger > 0) orderMsg += `- Burger: ${this.basket.burger} ta\n`;
      if (this.basket.pizza > 0) orderMsg += `- Pizza: ${this.basket.pizza} ta\n`;
      if (this.basket.drink > 0) orderMsg += `- Ichimlik: ${this.basket.drink} ta\n`;
      if (this.basket.snack > 0) orderMsg += `- Gazak: ${this.basket.snack} ta\n`;

      await ctx.telegram.sendMessage(this.ADMIN_GROUP_ID, orderMsg).catch((e) => this.logger.error(e));
      await ctx.telegram.sendLocation(this.ADMIN_GROUP_ID, loc.latitude, loc.longitude).catch((e) => this.logger.error(e));

      this.basket = { burger: 0, pizza: 0, drink: 0, snack: 0 };
      await this.showMainMenu(ctx);
    } catch (err) {
      this.logger.error("Buyurtma yuborishda xato:", err);
    }
  }

  @Action('add_to_basket')
  async onAdd(ctx: Context) {
    await ctx.answerCbQuery("Savatchaga qo'shildi! ✅").catch((e) => this.logger.warn(e));
    await ctx.reply("Savatchaga qo'shildi! Yana biror narsa olasizmi?");
  }

  async showBasket(ctx: Context) {
    let summary = "🛒 **Sizning savatchangiz:**\n\n";
    let hasItems = false;
    if (this.basket.burger > 0) { summary += `🍔 Burger: ${this.basket.burger} ta\n`; hasItems = true; }
    if (this.basket.pizza > 0) { summary += `🍕 Pizza: ${this.basket.pizza} ta\n`; hasItems = true; }
    if (this.basket.drink > 0) { summary += `🥤 Ichimlik: ${this.basket.drink} ta\n`; hasItems = true; }
    if (this.basket.snack > 0) { summary += `🍟 Gazak: ${this.basket.snack} ta\n`; hasItems = true; }

    if (!hasItems) return ctx.reply("Savatchangiz bo'sh 😕");

    await ctx.replyWithMarkdown(summary,
      Markup.inlineKeyboard([
        [Markup.button.callback('🚚 Buyurtma berish', 'confirm_order')],
        [Markup.button.callback('🗑 Tozalash', 'clear_basket')]
      ])
    );
  }

  @Action('confirm_order')
  async onConfirm(ctx: Context) {
    await ctx.answerCbQuery().catch((e) => this.logger.warn(e));
    await ctx.reply("Yetkazib berish uchun lokatsiyangizni yuboring: 📍",
      Markup.keyboard([[Markup.button.locationRequest('📍 Lokatsiyani yuborish')]]).oneTime().resize()
    );
  }

  @Action('clear_basket')
  async onClear(ctx: Context) {
    this.basket = { burger: 0, pizza: 0, drink: 0, snack: 0 };
    await ctx.answerCbQuery("Savatcha tozalandi 🗑️").catch((e) => this.logger.warn(e));
    await this.showMainMenu(ctx);
  }
}